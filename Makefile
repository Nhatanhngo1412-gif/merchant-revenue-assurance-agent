# RevGuard Monorepo Command Center (Windows PowerShell / CMD + macOS / Linux)
ifeq ($(OS),Windows_NT)
	PYTHON := .venv/Scripts/python.exe
	PIP := .venv/Scripts/pip.exe
	PYTEST := ../.venv/Scripts/pytest.exe
	RUFF := ../.venv/Scripts/ruff.exe
	PRECOMMIT := .venv/Scripts/pre-commit.exe
	NPM := npm.cmd
	NPX := npx.cmd
else
	PYTHON := .venv/bin/python
	PIP := .venv/bin/pip
	PYTEST := ../.venv/bin/pytest
	RUFF := ../.venv/bin/ruff
	PRECOMMIT := .venv/bin/pre-commit
	NPM := npm
	NPX := npx
endif

.PHONY: setup dev-be dev-fe lint test pre-commit docker-up docker-down d1-seed deploy-cf

setup:
	python -m venv .venv
	$(PIP) install --upgrade pip -r backend/requirements.txt
	cd frontend && $(NPM) install
	$(PRECOMMIT) install

dev-be:
	cd backend && ../$(PYTHON) -m uvicorn main:app --reload --port 8000

dev-fe:
	cd frontend && $(NPM) run dev

lint:
	cd backend && $(RUFF) check app main.py worker_entry.py tests
	cd backend && $(RUFF) format --check app main.py worker_entry.py tests
	cd frontend && $(NPM) run lint
	cd frontend && $(NPM) run typecheck

test:
	cd backend && $(PYTEST) -v
	cd frontend && $(NPM) run test

pre-commit:
	$(PRECOMMIT) run --all-files

docker-up:
	docker compose -f deployment/docker-compose.yml up -d --build

docker-down:
	docker compose -f deployment/docker-compose.yml down

d1-seed:
	$(PYTHON) deployment/cloudflare/seed_d1.py

deploy-cf:
	cd frontend && $(NPM) run deploy
