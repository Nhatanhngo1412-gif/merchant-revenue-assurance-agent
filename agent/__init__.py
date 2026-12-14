"""RevGuard Read-Only AI Agent module (US-06)."""

from agent.orchestrator import (
    analyze_order_pipeline,
    compute_forecast,
    deterministic_draft,
    evaluate_merchant_orders,
    evaluate_order,
    investigate_order,
)
from agent.tools import (
    READONLY_TOOL_ALLOWLIST,
    ReadOnlyToolRegistry,
    ToolNotAllowedError,
    openai_tool_schemas,
    tool_get_bank_txns,
    tool_get_carrier_cod,
    tool_get_contract,
    tool_get_evidence_graph,
    tool_get_gl_entries,
    tool_get_order,
    tool_get_payments,
    tool_get_settlements,
)
from agent.validator import (
    MIN_CONFIDENCE_THRESHOLD,
    ensure_no_raw_pii_in_payload,
    validate_and_finalize_proposal,
)

__all__ = [
    "MIN_CONFIDENCE_THRESHOLD",
    "READONLY_TOOL_ALLOWLIST",
    "ReadOnlyToolRegistry",
    "ToolNotAllowedError",
    "analyze_order_pipeline",
    "compute_forecast",
    "deterministic_draft",
    "ensure_no_raw_pii_in_payload",
    "evaluate_merchant_orders",
    "evaluate_order",
    "investigate_order",
    "openai_tool_schemas",
    "tool_get_bank_txns",
    "tool_get_carrier_cod",
    "tool_get_contract",
    "tool_get_evidence_graph",
    "tool_get_gl_entries",
    "tool_get_order",
    "tool_get_payments",
    "tool_get_settlements",
    "validate_and_finalize_proposal",
]
