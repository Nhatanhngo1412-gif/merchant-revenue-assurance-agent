"""Cloudflare Python Workers ASGI entrypoint binding D1 (`self.env.DB`) into FastAPI."""

from __future__ import annotations

from workers import WorkerEntrypoint, asgi

from main import app


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        app.state.cf_env = self.env
        return await asgi.fetch(app, request, self.env)
