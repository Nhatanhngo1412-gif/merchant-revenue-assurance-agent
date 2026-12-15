"""Schema contract & guardrail tests (US-01)."""

from datetime import date, datetime
import unittest
from pydantic import ValidationError

from data.schemas import (
    AgentProposal,
    ApprovalRecord,
    EvaluationResult,
    ExceptionCode,
    OrderRecord,
    PaymentChannel,
    Priority,
)


class TestSharedSchemas(unittest.TestCase):
    def test_order_rejects_float_vnd(self) -> None:
        with self.assertRaises(ValidationError):
            OrderRecord(
                order_id="ORD-FLOAT",
                merchant_id="MCH-018",
                channel=PaymentChannel.COD,
                provider_name="GHN",
                order_ref_external="EXT-1",
                order_timestamp=datetime(2026, 9, 10, 14, 0),
                order_value_vnd=2450000.5,  # type: ignore[arg-type]
            )

    def test_evidence_or_abstain_rejects_uncited_finding(self) -> None:
        with self.assertRaises(ValidationError):
            AgentProposal(
                proposal_id="PROP-001",
                merchant_id="MCH-018",
                order_id="ORD-00047",
                exception_code=ExceptionCode.COD_NOT_REMITTED,
                priority=Priority.P1,
                amount_at_stake_vnd=2_413_250,
                root_cause_summary="Carrier collected COD but never remitted.",
                recommended_action="File carrier claim",
                accountable_owner="Owner",
                required_approvers=2,
                deadline_hours=48,
                confidence=0.96,
                source_record_ids=[],
                alternative_explanation="Delayed batch settlement",
                draft_text="Claim letter",
                rule_version="v1.0",
            )

    def test_abstain_allows_empty_sources(self) -> None:
        proposal = AgentProposal(
            proposal_id="PROP-ABSTAIN",
            merchant_id="MCH-018",
            order_id="ORD-99999",
            exception_code=ExceptionCode.ABSTAIN_MISSING_EVIDENCE,
            priority=Priority.P3,
            amount_at_stake_vnd=500_000,
            root_cause_summary="Insufficient records to classify.",
            recommended_action="Request missing carrier statement",
            accountable_owner="Accountant",
            required_approvers=1,
            deadline_hours=48,
            confidence=0.35,
            source_record_ids=[],
            alternative_explanation="Statement not yet uploaded",
            missing_evidence=["carrier_statement"],
            draft_text="Please upload statement",
            rule_version="v1.0",
        )
        self.assertEqual(proposal.exception_code, ExceptionCode.ABSTAIN_MISSING_EVIDENCE)

    def test_maker_checker_enforced_above_1m_and_p0(self) -> None:
        with self.assertRaises(ValidationError):
            EvaluationResult(
                merchant_id="MCH-018",
                order_id="ORD-00047",
                as_of_date=date(2026, 12, 2),
                expected_net_vnd=2_413_250,
                actual_received_vnd=0,
                gap_vnd=-2_413_250,
                open_exposure_vnd=2_413_250,
                overdue_days=72,
                exception_code=ExceptionCode.COD_NOT_REMITTED,
                priority=Priority.P1,
                requires_two_approvers=False,
                rule_version="v1.0",
            )

        with self.assertRaises(ValidationError):
            ApprovalRecord(
                approval_id="APR-1",
                proposal_id="PROP-1",
                merchant_id="MCH-011",
                order_id="ORD-00373",
                required_approvers=2,
                approver_1="Trần Minh Anh",
                approver_2="trần minh anh",
            )


if __name__ == "__main__":
    unittest.main()
