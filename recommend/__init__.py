"""RevGuard Evidence Pack & VPBank Product Fit module (US-07)."""

from recommend.evidence_pack import (
    PACK_VERSION,
    build_evidence_pack,
    export_evidence_pack_json,
    export_evidence_pack_markdown,
    generate_action_draft,
    render_evidence_pack_markdown,
)
from recommend.vpbank_fit import (
    VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM,
    VPBANK_PRODUCT_CATALOG,
    recommend_vpbank_products,
)

__all__ = [
    "PACK_VERSION",
    "VPBANK_FEE_SCHEDULE_EFFECTIVE_FROM",
    "VPBANK_PRODUCT_CATALOG",
    "build_evidence_pack",
    "export_evidence_pack_json",
    "export_evidence_pack_markdown",
    "generate_action_draft",
    "recommend_vpbank_products",
    "render_evidence_pack_markdown",
]
