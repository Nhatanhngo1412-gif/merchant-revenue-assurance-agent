"""Versioned prompt templates for RevGuard AI Agent (US-06)."""

from prompt.templates import (
    PROMPT_VERSION,
    SYSTEM_PROMPT_INVESTIGATION,
    build_investigation_user_prompt,
)

__all__ = [
    "PROMPT_VERSION",
    "SYSTEM_PROMPT_INVESTIGATION",
    "build_investigation_user_prompt",
]
