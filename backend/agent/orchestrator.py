"""10-step deterministic Intelligence Agent orchestrator (Phase 10 / Module L)."""

from __future__ import annotations

import time
from datetime import timedelta

from django.utils import timezone

from analysis.models import MistakeFingerprint, SubmissionMistake
from knowledge.models import UserConceptMastery
from revision.models import RevisionItem
from submissions.models import Submission

from .models import AgentRun
from .policy import DecisionPolicy
from .tools import AgentContext, ToolRegistry


def _compute_recurrence_rate_30d(user) -> float | None:
    cutoff = timezone.now() - timedelta(days=30)
    total_fps = MistakeFingerprint.objects.filter(user=user, is_dismissed=False).count()
    if total_fps == 0:
        return None
    recurring_30d = MistakeFingerprint.objects.filter(
        user=user,
        is_dismissed=False,
        lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        last_seen_at__gte=cutoff,
    ).count()
    return round(recurring_30d / total_fps, 3)


def run_foresight_agent(
    user,
    *,
    trigger_type: str = AgentRun.TriggerType.MANUAL_RERUN,
    submission: Submission | None = None,
    tool_registry: ToolRegistry | None = None,
) -> AgentRun:
    """
    Execute Foresight's deterministic 10-step intelligence workflow and persist AgentRun.

    Steps:
        1. observe
        2. normalize
        3. static_analysis (policy-gated)
        4. classify
        5. fingerprint
        6. memory_update
        7. knowledge_update
        8. recommend
        9. revision_schedule
        10. evaluate_improvement
    """
    registry = tool_registry or ToolRegistry()
    run = AgentRun.objects.create(
        user=user,
        submission=submission,
        trigger_type=trigger_type,
        status=AgentRun.Status.RUNNING,
        current_step="observe",
    )
    ctx = AgentContext(user=user, run=run, trigger_type=trigger_type, submission=submission)
    decision = DecisionPolicy.decide(trigger_type, submission)

    try:
        # Steps 1-5 skipped for targeted FEEDBACK_RECONCILE runs
        if not decision.is_feedback_reconcile:
            # 1. Observe Submission
            t0 = time.perf_counter()
            sub_id = submission.id if submission else None
            ctx.record_step(
                "observe",
                "ok",
                int((time.perf_counter() - t0) * 1000),
                submission_id=sub_id,
                trigger_type=trigger_type,
            )

            # 2. Normalize Data
            t0 = time.perf_counter()
            run.current_step = "normalize"
            ctx.record_step(
                "normalize",
                "ok",
                int((time.perf_counter() - t0) * 1000),
                attempt_sequence=submission.attempt_sequence if submission else None,
                verdict=submission.verdict if submission else None,
            )

            # 3. Static Analysis (policy-gated)
            t0 = time.perf_counter()
            run.current_step = "static_analysis"
            if decision.run_static_analysis and submission is not None:
                ok, result = registry.run_static_analyzer(ctx)
                if ok and result is not None:
                    if isinstance(result, tuple) and len(result) == 2:
                        analysis_obj, mistakes_list = result
                        findings_count = len(mistakes_list) if mistakes_list is not None else 0
                        ctx.analysis_result = {
                            "analysis_id": getattr(analysis_obj, "id", None),
                            "status": getattr(analysis_obj, "status", None),
                            "findings_count": findings_count,
                        }
                    elif isinstance(result, dict):
                        ctx.analysis_result = result
                        findings_count = len(result.get("findings", []))
                    else:
                        ctx.analysis_result = None
                        mistakes_attr = getattr(result, "mistakes", None)
                        findings_count = (
                            mistakes_attr.count()
                            if hasattr(mistakes_attr, "count")
                            else len(mistakes_attr)
                            if isinstance(mistakes_attr, (list, tuple))
                            else 0
                        )
                    ctx.record_step(
                        "static_analysis",
                        "ok",
                        int((time.perf_counter() - t0) * 1000),
                        findings=findings_count,
                    )
                else:
                    ctx.record_step(
                        "static_analysis",
                        "degraded",
                        int((time.perf_counter() - t0) * 1000),
                        reason="analyzer_error_graceful_fallback",
                    )
            else:
                ctx.record_step(
                    "static_analysis",
                    "skipped",
                    int((time.perf_counter() - t0) * 1000),
                    reason=decision.skip_reason,
                )

            # 4. Classify Mistakes (6-layer epistemic separation)
            t0 = time.perf_counter()
            run.current_step = "classify"
            layers_qs = SubmissionMistake.objects.filter(submission__user=user)
            if submission is not None:
                layers_qs = layers_qs.filter(submission=submission)
            layers = sorted(set(layers_qs.values_list("epistemic_layer", flat=True)))
            ctx.record_step(
                "classify",
                "ok",
                int((time.perf_counter() - t0) * 1000),
                layers=layers,
            )

            # 5. Fingerprint Mistakes
            t0 = time.perf_counter()
            run.current_step = "fingerprint"
            ok, fps = registry.run_fingerprint_matcher(ctx)
            if ok and fps is not None:
                ctx.fingerprints = list(fps)
                ctx.record_step(
                    "fingerprint",
                    "ok",
                    int((time.perf_counter() - t0) * 1000),
                    fingerprint_count=len(ctx.fingerprints),
                )
            else:
                ctx.record_step(
                    "fingerprint",
                    "degraded",
                    int((time.perf_counter() - t0) * 1000),
                )

        # 6. Update Personal Mistake Memory
        t0 = time.perf_counter()
        run.current_step = "memory_update"
        if decision.is_feedback_reconcile:
            ok, fps = registry.run_fingerprint_matcher(ctx)
            if ok and fps is not None:
                ctx.fingerprints = list(fps)
        active_recurring = MistakeFingerprint.objects.filter(
            user=user,
            is_dismissed=False,
            lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        ).count()
        active_revision = MistakeFingerprint.objects.filter(
            user=user,
            is_dismissed=False,
            lifecycle_status=MistakeFingerprint.LifecycleStatus.UNDER_REVISION,
        ).count()
        ctx.record_step(
            "memory_update",
            "ok",
            int((time.perf_counter() - t0) * 1000),
            recurring=active_recurring,
            under_revision=active_revision,
        )

        # 7. Update Knowledge Profile
        t0 = time.perf_counter()
        run.current_step = "knowledge_update"
        ok, masteries = registry.run_knowledge_updater(ctx)
        if ok and masteries is not None:
            ctx.masteries = list(masteries)
            weak_count = sum(
                1
                for m in ctx.masteries
                if m.diagnostic_status
                in {
                    UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS,
                    UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS,
                }
            )
            ctx.record_step(
                "knowledge_update",
                "ok",
                int((time.perf_counter() - t0) * 1000),
                concepts_evaluated=len(ctx.masteries),
                weak_concepts=weak_count,
            )
        else:
            weak_count = 0
            ctx.record_step(
                "knowledge_update",
                "degraded",
                int((time.perf_counter() - t0) * 1000),
            )

        # 8. Refresh Recommendations
        t0 = time.perf_counter()
        run.current_step = "recommend"
        ok, recs = registry.run_recommender(ctx)
        if ok and recs is not None:
            ctx.recommendations = list(recs)
            ctx.record_step(
                "recommend",
                "ok",
                int((time.perf_counter() - t0) * 1000),
                top_problem_ids=[r.problem_id for r in ctx.recommendations[:5]],
                count=len(ctx.recommendations),
            )
        else:
            ctx.record_step(
                "recommend",
                "degraded",
                int((time.perf_counter() - t0) * 1000),
            )

        # 9. Schedule Revisions
        t0 = time.perf_counter()
        run.current_step = "revision_schedule"
        ok, rev_items = registry.run_revision_scheduler(ctx)
        if ok and rev_items is not None:
            ctx.revision_items = list(rev_items)
            due_count = sum(1 for r in ctx.revision_items if r.status == RevisionItem.Status.DUE)
            ctx.record_step(
                "revision_schedule",
                "ok",
                int((time.perf_counter() - t0) * 1000),
                total_items=len(ctx.revision_items),
                due_items=due_count,
            )
        else:
            due_count = 0
            ctx.record_step(
                "revision_schedule",
                "degraded",
                int((time.perf_counter() - t0) * 1000),
            )

        # 10. Evaluate Improvement
        t0 = time.perf_counter()
        run.current_step = "evaluate_improvement"
        recurrence_rate = _compute_recurrence_rate_30d(user)
        total_subs = Submission.objects.filter(user=user).count()
        ctx.record_step(
            "evaluate_improvement",
            "ok",
            int((time.perf_counter() - t0) * 1000),
            recurrence_rate_30d=recurrence_rate,
            total_submissions=total_subs,
        )

        run.status = (
            AgentRun.Status.PARTIAL_FAILURE
            if ctx.had_partial_failure
            else AgentRun.Status.COMPLETED
        )
        run.summary = {
            "recurrence_rate_30d": recurrence_rate,
            "recurring_mistakes": active_recurring,
            "under_revision_mistakes": active_revision,
            "weak_concepts": weak_count,
            "recommendations_count": len(ctx.recommendations),
            "due_revisions": due_count,
            "warnings": ctx.warnings,
            "steps_count": len(ctx.step_outputs),
        }
    except Exception as exc:
        run.status = AgentRun.Status.FAILED
        run.error_message = str(exc)
    finally:
        run.step_outputs = ctx.step_outputs
        run.tool_invocations = ctx.tool_invocations
        run.completed_at = timezone.now()
        run.save()

    return run
