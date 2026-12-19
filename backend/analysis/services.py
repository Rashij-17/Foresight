"""Orchestration service for C++ static analysis and 6-layer mistake persistence."""

from django.db import transaction

from submissions.models import Submission

from .engine.cpp_rules import compute_ast_metrics, estimate_cpp_complexity, run_cpp_dsa_rules
from .engine.external_analyzers import run_clang_sa, run_cppcheck
from .engine.multi_lang import run_java_static_pipeline, run_python_static_pipeline
from .engine.parser import AstIndex, UntrustedCodeValidationError, parse_cpp_ast
from .engine.types import ComplexityEstimate, FindingDraft, StaticAnalysisResult
from .fingerprinting import recompute_fingerprint_lifecycle, update_memory_for_submission
from knowledge.estimator import recompute_user_knowledge_map
from .models import EpistemicLayer, MistakeCategory, SubmissionAnalysis, SubmissionMistake
from .taxonomy import ensure_mistake_categories_seeded

VERDICT_CATEGORY_MAP = {
    Submission.Verdict.WA: "VERDICT_WA",
    Submission.Verdict.TLE: "VERDICT_TLE",
    Submission.Verdict.MLE: "VERDICT_MLE",
    Submission.Verdict.RE: "VERDICT_RE",
    Submission.Verdict.CE: "VERDICT_CE",
}


def run_cpp_static_pipeline(
    source_code: str,
    *,
    verdict: str = "UNKNOWN",
    run_external: bool = True,
) -> StaticAnalysisResult:
    """Execute in-process Tree-sitter AST rules + optional isolated CLI static analyzers."""
    tree, source_bytes, lines = parse_cpp_ast(source_code)
    ast_index = AstIndex(tree.root_node)
    ast_metrics = compute_ast_metrics(tree.root_node, source_bytes, lines, index=ast_index)
    complexity = estimate_cpp_complexity(tree.root_node, source_bytes, ast_metrics, index=ast_index)

    tools_used = ["tree_sitter", "dsa_rule_engine"]
    tool_warnings: list[str] = []
    findings = run_cpp_dsa_rules(tree.root_node, source_bytes, lines, verdict=verdict, index=ast_index)

    if run_external:
        cpp_findings, cpp_ran, cpp_warn = run_cppcheck(source_code)
        if cpp_ran:
            tools_used.append("cppcheck")
        if cpp_warn:
            tool_warnings.append(cpp_warn)
        findings.extend(cpp_findings)

        clang_findings, clang_ran, clang_warn = run_clang_sa(source_code)
        if clang_ran:
            tools_used.append("clang_sa")
        if clang_warn:
            tool_warnings.append(clang_warn)
        findings.extend(clang_findings)

    return StaticAnalysisResult(
        tools_used=tools_used,
        tool_warnings=tool_warnings,
        findings=findings,
        complexity=complexity,
        ast_metrics=ast_metrics,
    )


def analyze_submission(
    submission: Submission,
    *,
    run_external: bool = True,
) -> tuple[SubmissionAnalysis, list[SubmissionMistake]]:
    """
    Analyze a submission across all 6 epistemic layers without executing user code.
    Preserves prior user feedback statuses when re-analyzing matching findings.
    """
    categories = ensure_mistake_categories_seeded()
    drafts: list[FindingDraft] = []

    # Layer 1: Confirmed Platform Verdict
    if submission.verdict in VERDICT_CATEGORY_MAP:
        v_cat_code = VERDICT_CATEGORY_MAP[submission.verdict]
        drafts.append(
            FindingDraft(
                category_code=v_cat_code,
                epistemic_layer=EpistemicLayer.CONFIRMED_VERDICT,
                source_tool=SubmissionMistake.SourceTool.PLATFORM_API,
                rule_code=v_cat_code,
                confidence=1.0,
                evidence_level=SubmissionMistake.EvidenceLevel.CONFIRMED,
                explanation=f"Platform recorded verdict '{submission.verdict}' ({submission.raw_verdict or submission.verdict}).",
                corrective_action="Inspect inferred findings below or attach C++ source code if unavailable.",
                evidence_payload={
                    "verdict": submission.verdict,
                    "passed_test_count": submission.passed_test_count,
                },
            )
        )

    tools_used: list[str] = []
    tool_warnings: list[str] = []
    ast_metrics: dict = {}
    complexity = ComplexityEstimate(
        time_complexity="INSUFFICIENT_EVIDENCE",
        space_complexity="INSUFFICIENT_EVIDENCE",
        reason="Source code unavailable or language not yet supported for AST analysis.",
    )
    new_status = Submission.AnalysisStatus.METADATA_ONLY

    if not submission.source_code:
        if submission.verdict in VERDICT_CATEGORY_MAP:
            drafts.append(
                FindingDraft(
                    category_code="UNKNOWN_INSUFFICIENT_EVIDENCE",
                    epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                    source_tool=SubmissionMistake.SourceTool.PLATFORM_API,
                    rule_code="NO_SOURCE_CODE_ATTACHED",
                    confidence=0.20,
                    evidence_level=SubmissionMistake.EvidenceLevel.INSUFFICIENT,
                    explanation="No source code is attached to this submission; static root-cause analysis cannot run.",
                    corrective_action="Attach or upload your C++ source file in Submissions to diagnose code-level issues.",
                )
            )
    elif submission.language not in {
        Submission.Language.CPP,
        Submission.Language.PYTHON,
        Submission.Language.JAVA,
    }:
        tool_warnings.append(
            f"Static analyzer supports C++, Python, and Java; '{submission.language}' is metadata-only."
        )
        if submission.verdict in VERDICT_CATEGORY_MAP:
            drafts.append(
                FindingDraft(
                    category_code="UNKNOWN_INSUFFICIENT_EVIDENCE",
                    epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                    source_tool=SubmissionMistake.SourceTool.PLATFORM_API,
                    rule_code="LANGUAGE_NOT_YET_SUPPORTED",
                    confidence=0.25,
                    evidence_level=SubmissionMistake.EvidenceLevel.INSUFFICIENT,
                    explanation=f"Automated AST analysis supports C++, Python, and Java (submission language: {submission.language}).",
                    corrective_action="Manually record or confirm the mistake category in Mistake Intelligence.",
                )
            )
    else:
        try:
            if submission.language == Submission.Language.PYTHON:
                result = run_python_static_pipeline(
                    submission.source_code,
                    verdict=submission.verdict,
                )
            elif submission.language == Submission.Language.JAVA:
                result = run_java_static_pipeline(
                    submission.source_code,
                    verdict=submission.verdict,
                )
            else:
                result = run_cpp_static_pipeline(
                    submission.source_code,
                    verdict=submission.verdict,
                    run_external=run_external,
                )
            tools_used = result.tools_used
            tool_warnings = result.tool_warnings
            ast_metrics = result.ast_metrics
            complexity = result.complexity
            drafts.extend(result.findings)
            new_status = Submission.AnalysisStatus.ANALYZED

            has_code_issue = any(
                d.epistemic_layer
                in {EpistemicLayer.STATIC_FINDING, EpistemicLayer.INFERRED_ROOT_CAUSE}
                for d in result.findings
            )
            if submission.verdict == Submission.Verdict.WA and not has_code_issue:
                if submission.passed_test_count is not None and submission.passed_test_count > 0:
                    drafts.append(
                        FindingDraft(
                            category_code="EDGE_CASES",
                            epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                            source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                            rule_code="WA_PARTIAL_TESTS_EDGE_CASE",
                            confidence=0.45,
                            evidence_level=SubmissionMistake.EvidenceLevel.LOW,
                            explanation=f"Solution passed {submission.passed_test_count} test(s) before WA with no obvious static syntax traps; edge cases or subtle logic conditions are plausible.",
                            corrective_action="Test n=0/1, negative values, duplicates, and extremal constraints.",
                        )
                    )
                else:
                    drafts.append(
                        FindingDraft(
                            category_code="UNKNOWN_INSUFFICIENT_EVIDENCE",
                            epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                            source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                            rule_code="STATIC_CLEAN_BUT_WA",
                            confidence=0.30,
                            evidence_level=SubmissionMistake.EvidenceLevel.INSUFFICIENT,
                            explanation="Static C++ rules found no structural pattern matching this Wrong Answer; the defect may be problem-specific logic.",
                            corrective_action="Inspect algorithm invariants and reclassify the root cause once identified.",
                        )
                    )
        except UntrustedCodeValidationError as exc:
            tool_warnings.append(str(exc))
            new_status = Submission.AnalysisStatus.FAILED

    # Deduplicate drafts by (rule_code, start_line)
    seen_keys: set[tuple[str, int | None]] = set()
    unique_drafts: list[FindingDraft] = []
    for d in drafts:
        key = (d.rule_code, d.start_line)
        if key not in seen_keys:
            seen_keys.add(key)
            unique_drafts.append(d)

    with transaction.atomic():
        # Preserve prior user feedback on matching (rule_code, start_line)
        prior_feedback = {
            (m.rule_code, m.start_line): (
                m.user_feedback_status,
                m.epistemic_layer,
                m.reclassified_category_id,
            )
            for m in SubmissionMistake.objects.filter(submission=submission)
        }
        SubmissionMistake.objects.filter(submission=submission).delete()

        analysis_obj, _ = SubmissionAnalysis.objects.update_or_create(
            submission=submission,
            defaults={
                "tools_used": tools_used,
                "tool_warnings": tool_warnings,
                "estimated_time_complexity": complexity.time_complexity,
                "estimated_space_complexity": complexity.space_complexity,
                "complexity_reason": complexity.reason,
                "ast_metrics": ast_metrics,
            },
        )

        created_mistakes: list[SubmissionMistake] = []
        for draft in unique_drafts:
            cat = categories.get(
                draft.category_code,
                categories["UNKNOWN_INSUFFICIENT_EVIDENCE"],
            )
            prev = prior_feedback.get((draft.rule_code, draft.start_line))
            feedback_status = SubmissionMistake.FeedbackStatus.PENDING
            layer = draft.epistemic_layer
            reclass_id = None
            if prev and prev[0] != SubmissionMistake.FeedbackStatus.PENDING:
                feedback_status, layer, reclass_id = prev

            created_mistakes.append(
                SubmissionMistake.objects.create(
                    submission=submission,
                    category=cat,
                    epistemic_layer=layer,
                    source_tool=draft.source_tool,
                    rule_code=draft.rule_code,
                    confidence=draft.confidence,
                    evidence_level=draft.evidence_level,
                    start_line=draft.start_line,
                    end_line=draft.end_line,
                    evidence_payload=draft.evidence_payload,
                    explanation=draft.explanation,
                    corrective_action=draft.corrective_action,
                    user_feedback_status=feedback_status,
                    reclassified_category_id=reclass_id,
                )
            )

        submission.analysis_status = new_status
        submission.save(update_fields=["analysis_status"])

    update_memory_for_submission(submission)
    recompute_user_knowledge_map(submission.user)
    refreshed = list(
        SubmissionMistake.objects.filter(submission=submission)
        .select_related("category", "reclassified_category", "fingerprint", "submission__problem")
    )
    return analysis_obj, refreshed


def apply_finding_feedback(
    finding: SubmissionMistake,
    *,
    action: str,
    reclassified_category_code: str = "",
) -> SubmissionMistake:
    """Apply user confirm / dismiss / reclassify decision to an analysis finding."""
    categories = ensure_mistake_categories_seeded()
    previous_fp = finding.fingerprint

    if action == "confirm":
        finding.user_feedback_status = SubmissionMistake.FeedbackStatus.CONFIRMED
        finding.epistemic_layer = EpistemicLayer.USER_CONFIRMED
        finding.confidence = 1.0
        finding.evidence_level = SubmissionMistake.EvidenceLevel.CONFIRMED
        finding.save()
        update_memory_for_submission(finding.submission)
    elif action == "dismiss":
        finding.user_feedback_status = SubmissionMistake.FeedbackStatus.DISMISSED
        finding.fingerprint = None
        finding.save()
        if previous_fp:
            recompute_fingerprint_lifecycle(previous_fp)
    elif action == "reclassify":
        target = categories.get(reclassified_category_code)
        if target is None:
            raise ValueError(f"Unknown category '{reclassified_category_code}'.")
        finding.user_feedback_status = SubmissionMistake.FeedbackStatus.RECLASSIFIED
        finding.epistemic_layer = EpistemicLayer.USER_CONFIRMED
        finding.reclassified_category = target
        finding.confidence = 1.0
        finding.evidence_level = SubmissionMistake.EvidenceLevel.CONFIRMED
        finding.fingerprint = None
        finding.save()
        if previous_fp:
            recompute_fingerprint_lifecycle(previous_fp)
        update_memory_for_submission(finding.submission)
    else:
        raise ValueError("Invalid action. Use 'confirm', 'dismiss', or 'reclassify'.")

    finding.refresh_from_db()
    recompute_user_knowledge_map(finding.submission.user)
    return finding
