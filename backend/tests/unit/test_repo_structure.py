"""Automated structural audit asserting every repository folder has a mini README.md and all required artifacts exist."""

from __future__ import annotations

from pathlib import Path

SKIP_DIRS = {
    ".git",
    ".github",
    ".venv",
    "venv",
    "node_modules",
    "dist",
    "__pycache__",
    ".pytest_cache",
    ".ruff_cache",
    ".wrangler",
    ".cloudflare",
    ".generated",
    ".python_packages",
    "data",
}


def test_every_repository_folder_has_readme_and_required_deliverables_exist() -> None:
    repo_root = Path(__file__).resolve().parents[3]

    required_files = [
        "README.md",
        "Makefile",
        ".pre-commit-config.yaml",
        "deployment/Dockerfile",
        "deployment/docker-compose.yml",
        "deployment/Makefile",
        "deployment/postgres/init.sql",
        "docs/design/BRAND_DESIGN.md",
        "docs/design/LOGO_SPEC.md",
        "docs/design/WIREFRAMES.md",
        "frontend/DESIGN.md",
        "frontend/public/logo.svg",
        "frontend/public/logo-mark.svg",
        "prompt/Prompt_Engineering_Doc.md",
        "backend/main.py",
        "backend/requirements.txt",
        "backend/.env.example",
    ]
    for rel in required_files:
        assert (repo_root / rel).is_file(), f"Missing required deliverable file: {rel}"

    # Verify every Frontend feature module matches the standard feature layout
    features_root = repo_root / "frontend" / "src" / "features"
    required_feature_entries = ("api.ts", "hooks.ts", "types.ts", "components", "pages", "README.md")
    for feat_dir in sorted(p for p in features_root.iterdir() if p.is_dir()):
        for entry in required_feature_entries:
            assert (feat_dir / entry).exists(), (
                f"Frontend feature '{feat_dir.name}' missing required entry '{entry}'"
            )

    missing_readmes: list[str] = []
    for d in sorted(repo_root.rglob("*")):
        if not d.is_dir():
            continue
        parts = d.relative_to(repo_root).parts
        # Allow runtime backend/data sqlite folder created dynamically during tests
        if any(p in SKIP_DIRS and not (p == "data" and parts[0] == "dataset") for p in parts):
            continue
        if not (d / "README.md").is_file():
            missing_readmes.append(d.relative_to(repo_root).as_posix())

    assert not missing_readmes, f"Folders missing mini README.md: {missing_readmes}"
