"""Root FastAPI entrypoint for Vercel zero-config FastAPI runtime."""

from api.main import app

__all__ = ["app"]
