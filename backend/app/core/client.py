"""Database connection pool (SQLite / PostgreSQL / Cloudflare D1) & OpenAI-compatible LLM client."""

from __future__ import annotations

import ipaddress
import json
import os
import sqlite3
import sys
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from app.config.settings import AppSettings
from app.core.exceptions import UpstreamLLMError


def _to_python(val: Any) -> Any:
    """Convert Cloudflare Pyodide JsProxy objects recursively into plain Python dicts/lists."""
    if hasattr(val, "to_py"):
        return val.to_py()
    return val


def _pg_sql(sql: str) -> str:
    """Translate standard `?` positional placeholders into PostgreSQL `%s` placeholders."""
    return sql.replace("?", "%s")


class DatabaseClient:
    """Unified async database client over SQLite (local/test), PostgreSQL (Docker), and D1 (Cloudflare)."""

    def __init__(
        self,
        *,
        backend: str,
        sqlite_path: Path | None = None,
        postgres_url: str | None = None,
        d1_binding: Any | None = None,
    ) -> None:
        self.backend = backend
        self.sqlite_path = sqlite_path
        self.postgres_url = postgres_url
        self.d1_binding = d1_binding
        self._pg_pool: Any | None = None

    @classmethod
    def from_runtime(cls, settings: AppSettings, cf_env: Any | None = None) -> DatabaseClient:
        d1 = getattr(cf_env, "DB", None) if cf_env is not None else None
        if d1 is not None or settings.database_backend == "d1":
            return cls(backend="d1", d1_binding=d1)
        if settings.database_backend == "postgres" or settings.database_url.startswith(
            ("postgresql://", "postgres://")
        ):
            return cls(backend="postgres", postgres_url=settings.database_url)
        return cls(backend="sqlite", sqlite_path=settings.resolved_sqlite_path())

    async def _ensure_pg_pool(self) -> Any:
        if self._pg_pool is None:
            from psycopg.rows import dict_row
            from psycopg_pool import AsyncConnectionPool

            self._pg_pool = AsyncConnectionPool(
                conninfo=self.postgres_url or "",
                min_size=1,
                max_size=8,
                open=False,
                kwargs={"row_factory": dict_row},
            )
            await self._pg_pool.open()
        return self._pg_pool

    def _open_sqlite(self) -> sqlite3.Connection:
        assert self.sqlite_path is not None
        self.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.sqlite_path), timeout=15.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA busy_timeout = 15000;")
        try:
            conn.execute("PRAGMA journal_mode = WAL;")
        except sqlite3.OperationalError:
            pass
        return conn

    async def fetch_all(self, sql: str, params: Sequence[Any] = ()) -> list[dict[str, Any]]:
        if self.backend == "d1":
            stmt = self.d1_binding.prepare(sql)
            if params:
                stmt = stmt.bind(*params)
            res = await stmt.all()
            rows = (
                _to_python(res.results) if hasattr(res, "results") else _to_python(res).get("results", [])
            )
            return [dict(r) for r in rows]

        if self.backend == "postgres":
            pool = await self._ensure_pg_pool()
            async with pool.connection() as conn:
                async with conn.cursor() as cur:
                    await cur.execute(_pg_sql(sql), tuple(params))
                    rows = await cur.fetchall()
                    return [dict(r) for r in rows]

        conn = self._open_sqlite()
        try:
            rows = conn.execute(sql, tuple(params)).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()

    async def fetch_one(self, sql: str, params: Sequence[Any] = ()) -> dict[str, Any] | None:
        rows = await self.fetch_all(sql, params)
        return rows[0] if rows else None

    async def execute(self, sql: str, params: Sequence[Any] = ()) -> None:
        if self.backend == "d1":
            stmt = self.d1_binding.prepare(sql)
            if params:
                stmt = stmt.bind(*params)
            await stmt.run()
            return

        if self.backend == "postgres":
            pool = await self._ensure_pg_pool()
            async with pool.connection() as conn:
                async with conn.cursor() as cur:
                    await cur.execute(_pg_sql(sql), tuple(params))
                await conn.commit()
            return

        conn = self._open_sqlite()
        try:
            conn.execute(sql, tuple(params))
            conn.commit()
        finally:
            conn.close()

    async def execute_many(self, sql: str, params_seq: Sequence[Sequence[Any]]) -> None:
        if not params_seq:
            return
        if self.backend == "d1":
            for params in params_seq:
                stmt = self.d1_binding.prepare(sql)
                if params:
                    stmt = stmt.bind(*params)
                await stmt.run()
            return

        if self.backend == "postgres":
            pool = await self._ensure_pg_pool()
            async with pool.connection() as conn:
                async with conn.cursor() as cur:
                    await cur.executemany(_pg_sql(sql), [tuple(p) for p in params_seq])
                await conn.commit()
            return

        conn = self._open_sqlite()
        try:
            conn.executemany(sql, [tuple(p) for p in params_seq])
            conn.commit()
        finally:
            conn.close()

    async def execute_script(self, statements: Sequence[str]) -> None:
        if self.backend == "d1":
            for stmt_sql in statements:
                clean = stmt_sql.strip()
                if clean:
                    await self.d1_binding.prepare(clean).run()
            return

        if self.backend == "postgres":
            pool = await self._ensure_pg_pool()
            async with pool.connection() as conn:
                async with conn.cursor() as cur:
                    for stmt_sql in statements:
                        clean = stmt_sql.strip()
                        if clean:
                            await cur.execute(clean)
                await conn.commit()
            return

        conn = self._open_sqlite()
        try:
            for stmt_sql in statements:
                clean = stmt_sql.strip()
                if clean:
                    conn.execute(clean)
            conn.commit()
        finally:
            conn.close()

    async def close(self) -> None:
        if self._pg_pool is not None:
            await self._pg_pool.close()
            self._pg_pool = None


_BLOCKED_METADATA_HOSTS = {
    "169.254.169.254",
    "169.254.170.2",
    "metadata.google.internal",
    "metadata.goog",
    "0.0.0.0",
}


def _is_private_or_local_host(host: str) -> bool:
    if (
        host in {"localhost", "127.0.0.1", "::1", "ollama", "vllm", "host.docker.internal"}
        or host.endswith(".local")
        or host.endswith(".internal")
    ):
        return True
    try:
        ip = ipaddress.ip_address(host)
        return ip.is_private or ip.is_loopback or ip.is_link_local
    except ValueError:
        return False


def validate_llm_endpoint_url(endpoint: str) -> str:
    """Reject non-HTTP(S) schemes and SSRF targets while supporting 100% On-Premise Bank VPC LLMs."""
    parsed = urlparse(endpoint)
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").strip().lower()
    if scheme not in {"http", "https"} or not host:
        raise UpstreamLLMError(
            "Địa chỉ LLM API không hợp lệ: chỉ hỗ trợ giao thức http:// hoặc https:// kèm tên miền."
        )
    if host in _BLOCKED_METADATA_HOSTS:
        raise UpstreamLLMError("Địa chỉ LLM API bị chặn vì thuộc dải metadata nội bộ.")

    allow_private = os.environ.get("ALLOW_PRIVATE_LLM_ENDPOINTS", "").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }
    is_prod = bool(os.environ.get("VERCEL")) or os.environ.get("APP_ENV", "").lower() == "production"
    if is_prod and not allow_private:
        if scheme != "https":
            raise UpstreamLLMError("Môi trường production chỉ cho phép kết nối LLM API qua HTTPS.")
        if (
            host in {"localhost", "127.0.0.1", "::1"}
            or host.endswith(".local")
            or host.endswith(".internal")
        ):
            raise UpstreamLLMError("Địa chỉ LLM API bị chặn vì trỏ tới mạng nội bộ.")
        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                raise UpstreamLLMError("Địa chỉ IP nội bộ không được phép dùng làm LLM API endpoint.")
        except ValueError:
            pass
    return endpoint


def normalize_chat_completions_url(base_url: str) -> str:
    """Normalize any OpenAI-compatible Base URL into its exact `/chat/completions` endpoint."""
    clean = (base_url or "https://api.openai.com/v1").strip().rstrip("/")
    if clean.endswith("/chat/completions"):
        return clean
    return f"{clean}/chat/completions"


class LLMRuntimeConfig:
    """Effective per-request LLM configuration (from Custom API Settings tab or server .env)."""

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        model: str,
        temperature: float = 0.0,
        top_p: float = 1.0,
        max_tokens: int = 2600,
        max_tool_rounds: int = 5,
        timeout_seconds: float = 30.0,
        source: str = "env",
    ) -> None:
        self.base_url = base_url.strip() or "https://api.openai.com/v1"
        self.endpoint = normalize_chat_completions_url(self.base_url)
        self.api_key = api_key.strip()
        self.model = model.strip() or "gpt-4o-mini"
        self.temperature = max(0.0, min(1.0, float(temperature)))
        self.top_p = max(0.1, min(1.0, float(top_p)))
        self.max_tokens = max(128, min(4096, int(max_tokens)))
        self.max_tool_rounds = max(1, min(8, int(max_tool_rounds)))
        self.timeout_seconds = timeout_seconds
        self.source = source

    @property
    def is_local_onprem(self) -> bool:
        host = (urlparse(self.endpoint).hostname or "").strip().lower()
        return _is_private_or_local_host(host)

    @property
    def is_configured(self) -> bool:
        if self.is_local_onprem and self.source != "offline_forced":
            return True
        return bool(
            self.api_key
            and not self.api_key.startswith("your_")
            and self.api_key not in {"sk-...", "none", "offline"}
        )


class LLMHttpClient:
    """Async OpenAI-compatible Chat Completions + Function/Tool-Calling HTTP client."""

    supports_response_format: bool = True

    async def chat_completion(
        self,
        config: LLMRuntimeConfig,
        *,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        tool_choice: str | dict[str, Any] | None = "auto",
        response_format: dict[str, Any] | None = None,
    ) -> tuple[dict[str, Any], int]:
        """Send 1 chat completion turn and return `(response_json, latency_ms)`."""
        if not config.is_configured:
            raise UpstreamLLMError("Chưa cấu hình API Key cho LLM Agent.")
        validate_llm_endpoint_url(config.endpoint)

        payload: dict[str, Any] = {
            "model": config.model,
            "messages": messages,
            "temperature": config.temperature,
            "top_p": config.top_p,
            "max_tokens": config.max_tokens,
        }
        if tools:
            payload["tools"] = tools
            if tool_choice is not None:
                payload["tool_choice"] = tool_choice
        elif response_format is not None:
            payload["response_format"] = response_format

        headers = {
            "Content-Type": "application/json",
        }
        if config.api_key:
            headers["Authorization"] = f"Bearer {config.api_key}"
        elif config.is_local_onprem:
            headers["Authorization"] = "Bearer ollama-local"

        import asyncio

        import httpx

        max_attempts = 3
        last_exc: UpstreamLLMError | None = None
        for attempt in range(1, max_attempts + 1):
            t0 = time.perf_counter()
            if sys.platform == "emscripten":
                from pyodide.http import pyfetch

                try:
                    resp = await pyfetch(
                        config.endpoint,
                        method="POST",
                        headers=headers,
                        body=json.dumps(payload, ensure_ascii=False),
                    )
                    status = int(resp.status)
                    raw_text = await resp.string()
                except Exception as exc:
                    raise UpstreamLLMError(
                        f"Không thể kết nối tới LLM API ({config.endpoint}): {exc}",
                        details={"endpoint": config.endpoint},
                    ) from exc
            else:
                try:
                    timeout = httpx.Timeout(config.timeout_seconds, connect=12.0)
                    async with httpx.AsyncClient(timeout=timeout) as client:
                        resp = await client.post(config.endpoint, headers=headers, json=payload)
                        status = resp.status_code
                        raw_text = resp.text
                except httpx.TimeoutException as exc:
                    raise UpstreamLLMError(
                        f"LLM API phản hồi quá hạn ({config.timeout_seconds:.0f}s) tại {config.endpoint}.",
                        details={"endpoint": config.endpoint, "timeout_seconds": config.timeout_seconds},
                    ) from exc
                except httpx.HTTPError as exc:
                    raise UpstreamLLMError(
                        f"Lỗi kết nối tới LLM API ({config.endpoint}): {exc}",
                        details={"endpoint": config.endpoint},
                    ) from exc

            latency_ms = int((time.perf_counter() - t0) * 1000)
            if status in {429, 503} and attempt < max_attempts:
                await asyncio.sleep(1.2 * attempt)
                continue
            if status >= 400:
                snippet = raw_text[:320]
                last_exc = UpstreamLLMError(
                    f"LLM API trả mã lỗi HTTP {status} từ {config.endpoint}: {snippet}",
                    details={"http_status": status, "endpoint": config.endpoint},
                )
                raise last_exc
            break

        try:
            data = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            raise UpstreamLLMError(f"Phản hồi từ {config.endpoint} không phải JSON hợp lệ.") from exc

        if not isinstance(data, dict) or "choices" not in data:
            raise UpstreamLLMError(
                f"Phản hồi từ {config.endpoint} thiếu trường chuẩn 'choices' của OpenAI."
            )
        return data, latency_ms
