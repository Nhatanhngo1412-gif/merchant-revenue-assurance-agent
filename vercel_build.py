"""Vercel build hook for RevGuard FastAPI deployment.

When deployed via Git integration, all repository files are already present and
this script simply verifies the dataset and UI assets. When deployed via a
lightweight MCP bootstrap payload, it fetches the pinned commit archive from the
public GitHub repository so the serverless bundle contains the full 2,400-order
SQLite dataset and static UI assets without multi-megabyte inline JSON uploads.
"""

from __future__ import annotations

import io
import os
from pathlib import Path
import shutil
import tarfile
import urllib.request

REPO_ARCHIVE_URL = os.environ.get(
    "REVGUARD_ARCHIVE_URL",
    "https://codeload.github.com/Nhatanhngo1412-gif/merchant-revenue-assurance-agent/tar.gz/refs/heads/feat/sprint2-real-dataset-unified-platform",
)

SKIP_TOP_DIRS = {"tests", "docs", "scripts", ".github"}


def main() -> None:
    root = Path.cwd()
    sqlite_path = root / "dataset" / "data" / "revenue_assurance.sqlite"
    ui_index = root / "ui" / "index.html"
    v2_routes = root / "api" / "v2_routes.py"

    if sqlite_path.is_file() and ui_index.is_file() and v2_routes.is_file():
        print(f"[vercel_build] Repository assets already present ({sqlite_path.stat().st_size} bytes).")
        return

    print(f"[vercel_build] Hydrating workspace from {REPO_ARCHIVE_URL} ...")
    req = urllib.request.Request(
        REPO_ARCHIVE_URL,
        headers={"User-Agent": "RevGuard-Vercel-Builder/1.0"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        archive_bytes = resp.read()

    print(f"[vercel_build] Downloaded archive ({len(archive_bytes)} bytes). Extracting...")
    extracted = 0
    with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:gz") as tf:
        for member in tf.getmembers():
            if not member.isfile():
                continue
            parts = Path(member.name).parts
            if len(parts) < 2:
                continue
            rel_parts = parts[1:]
            if rel_parts[0] in SKIP_TOP_DIRS:
                continue
            if len(rel_parts) == 3 and rel_parts[0] == "dataset" and rel_parts[1] == "data" and rel_parts[2].endswith(".csv"):
                continue
            # Keep the deployment's own pyproject.toml / vercel_build.py intact
            rel_posix = "/".join(rel_parts)
            if rel_posix in {"pyproject.toml", "vercel_build.py", ".vercelignore"}:
                continue
            dest = (root / Path(*rel_parts)).resolve()
            if not str(dest).startswith(str(root.resolve())):
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            src_f = tf.extractfile(member)
            if src_f is not None:
                with src_f, open(dest, "wb") as out_f:
                    shutil.copyfileobj(src_f, out_f)
                extracted += 1

    if not sqlite_path.is_file():
        raise RuntimeError("Missing dataset/data/revenue_assurance.sqlite after archive extraction!")
    print(
        f"[vercel_build] Extracted {extracted} files. "
        f"SQLite={sqlite_path.stat().st_size} bytes, UI={ui_index.is_file()}"
    )


if __name__ == "__main__":
    main()
