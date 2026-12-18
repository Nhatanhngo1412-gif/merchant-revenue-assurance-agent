# Multi-stage unified Dockerfile for both Backend (`--target backend`) and Frontend (`--target frontend`)

FROM python:3.12-slim AS backend
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends curl libpq5 && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r ./backend/requirements.txt
COPY dataset ./dataset
COPY prompt ./prompt
COPY backend ./backend
RUN useradd -m -u 10001 revguard && chown -R revguard:revguard /srv
USER revguard
WORKDIR /srv/backend
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --retries=3 CMD curl -fsS http://127.0.0.1:8000/api/v1/health || exit 1
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

FROM node:22-alpine AS frontend-builder
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
ENV VITE_BUILD_TARGET=docker
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS frontend
COPY deployment/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-builder /build/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
