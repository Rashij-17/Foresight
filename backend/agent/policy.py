"""Deterministic rule-based DecisionPolicy controlling which agent steps execute."""

from __future__ import annotations

from dataclasses import dataclass

from submissions.models import Submission

from .models import AgentRun


@dataclass(frozen=True)
class PolicyDecision:
    run_static_analysis: bool
    skip_reason: str = ""
    is_feedback_reconcile: bool = False


class DecisionPolicy:
    """
    Transparent, reproducible controller deciding pipeline branching.

    Rules:
    - FEEDBACK_RECONCILE runs Steps 6-10 only (skips ingestion/static analysis).
    - Live contest submissions (`is_contest_submission=True`) suppress static analysis & hints.
    - Submissions without source code skip AST static analysis cleanly.
    """

    @staticmethod
    def decide(trigger_type: str, submission: Submission | None) -> PolicyDecision:
        if trigger_type == AgentRun.TriggerType.FEEDBACK_RECONCILE:
            return PolicyDecision(
                run_static_analysis=False,
                skip_reason="feedback_reconcile_steps_6_to_10_only",
                is_feedback_reconcile=True,
            )

        if submission is None:
            return PolicyDecision(
                run_static_analysis=False,
                skip_reason="no_target_submission",
            )

        if submission.is_contest_submission:
            return PolicyDecision(
                run_static_analysis=False,
                skip_reason="live_contest_lockout_active",
            )

        if not (submission.source_code or "").strip():
            return PolicyDecision(
                run_static_analysis=False,
                skip_reason="metadata_only_no_source",
            )

        return PolicyDecision(run_static_analysis=True)
