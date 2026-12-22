"""Typed application configuration powered by pydantic-settings."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_OFFICIAL_PUBLIC_LLM_HOSTS: frozenset[str] = frozenset(
    {
        "api.openai.com",
        "generativelanguage.googleapis.com",
        "api.deepseek.com",
    }
)


def _default_repo_root() -> Path:
    return Path(__file__).resolve().parents[3]


class AppSettings(BaseSettings):
    """Centralized typed settings for Local, Docker PostgreSQL, and Cloudflare Workers + D1."""

    model_config = SettingsConfigDict(
        env_file=(
            ".env",
            "../.env",
            str(_default_repo_root() / "backend" / ".env"),
            str(_default_repo_root() / ".env"),
        ),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "RevGuard — VPBank AI Merchant Revenue Assurance Agent"
    app_version: str = "2.0.0"
    app_env: Literal["development", "staging", "production", "test"] = "development"
    api_v1_prefix: str = "/api/v1"

    database_backend: Literal["auto", "sqlite", "postgres", "d1"] = "auto"
    database_url: str = Field(default="sqlite:///./backend/data/revguard.db")
    dataset_dir: str = Field(default="")
    sandbox_as_of_date: str = "2026-12-02"

    llm_provider: str = "openai_compatible"
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_temperature: float = 0.0
    llm_top_p: float = 1.0
    llm_max_tokens: int = 2600
    llm_max_tool_rounds: int = 5
    llm_timeout_seconds: float = 55.0
    allow_private_llm_endpoints: bool = False

    cors_origins: list[str] = Field(default_factory=lambda: ["*"])

    @model_validator(mode="after")
    def _enforce_official_cloud_llm_policy(self) -> AppSettings:
        """Block unapproved 3rd-party proxy env vars on public cloud deployments (Vercel/production)."""
        if (
            self.app_env == "production" or os.environ.get("VERCEL")
        ) and not self.allow_private_llm_endpoints:
            host = (urlparse((self.llm_base_url or "").strip()).hostname or "").lower()
            if host not in _OFFICIAL_PUBLIC_LLM_HOSTS:
                self.llm_base_url = "https://api.openai.com/v1"
                self.llm_model = "gpt-4o-mini"
                self.llm_api_key = ""
        return self

    def resolved_dataset_dir(self) -> Path:
        if self.dataset_dir:
            return Path(self.dataset_dir).resolve()
        return (_default_repo_root() / "dataset").resolve()

    def resolved_sqlite_path(self) -> Path:
        raw = self.database_url
        if raw.startswith("sqlite:///"):
            rel = raw[len("sqlite:///") :]
            p = Path(rel)
            if p.is_absolute():
                return p
            if os.environ.get("VERCEL"):
                return Path("/tmp/revguard.db")
            return (_default_repo_root() / p).resolve()
        if os.environ.get("VERCEL"):
            return Path("/tmp/revguard.db")
        return (_default_repo_root() / "backend" / "data" / "revguard.db").resolve()


@lru_cache(maxsize=1)
def get_settings() -> AppSettings:
    """Return cached singleton AppSettings."""
    return AppSettings()
