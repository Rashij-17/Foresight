"""Deterministic mistake fingerprinting and longitudinal personal memory engine (Modules F & G)."""

from __future__ import annotations

import hashlib
import math
import re
from collections import Counter
from datetime import timedelta
from typing import Iterable

from django.db import transaction
from django.utils import timezone

from submissions.models import Submission

from .engine.parser import UntrustedCodeValidationError, parse_cpp_ast
from .models import (
    EpistemicLayer,
    MistakeCategory,
    MistakeFingerprint,
    MistakeHistorySnapshot,
    SubmissionMistake,
)

COSINE_MERGE_THRESHOLD = 0.82
MIN_CLEAN_FOR_IMPROVING = 2
MIN_CLEAN_FOR_RESOLVED = 4
MIN_DAYS_FOR_RESOLVED = 14

# Deterministic rule -> canonical algorithmic pattern & readable title mapping.
# Equivalent rules within the same category share a pattern family so structurally
# related bugs across different problems link into one personal mistake memory.
RULE_PATTERN_MAP: dict[str, tuple[str, str]] = {
    "CPP_UNINIT_VAR": (
        "UNINITIALIZED_LOCAL_SCALAR",
        "Uninitialized local scalar variables before read",
    ),
    "CPP_OFF_BY_ONE_LOOP": (
        "INCLUSIVE_UPPER_BOUND_INDEXING",
        "Inclusive upper-bound loop / off-by-one array indexing",
    ),
    "CPP_OOB_INDEX": (
        "INCLUSIVE_UPPER_BOUND_INDEXING",
        "Inclusive upper-bound loop / off-by-one array indexing",
    ),
    "CPP_BSEARCH_INFINITE_LOOP": (
        "BINARY_SEARCH_BOUND_UPDATE",
        "Binary search midpoint / boundary non-termination",
    ),
    "CPP_INFINITE_LOOP_RISK": (
        "LOOP_TERMINATION_PROGRESS",
        "Unbounded loop missing progress or termination guard",
    ),
    "CPP_INT_MUL_OVERFLOW": (
        "SIGNED_32BIT_ARITHMETIC_OVERFLOW",
        "32-bit signed multiplication or accumulation overflow",
    ),
    "CPP_INT_SHIFT_OVERFLOW": (
        "SIGNED_32BIT_ARITHMETIC_OVERFLOW",
        "32-bit signed multiplication or accumulation overflow",
    ),
    "CPP_ACCUMULATE_INT_OVERFLOW": (
        "SIGNED_32BIT_ARITHMETIC_OVERFLOW",
        "32-bit signed multiplication or accumulation overflow",
    ),
    "CPP_MISSING_RETURN": (
        "MISSING_NONVOID_RETURN",
        "Non-void function control path missing return statement",
    ),
    "CPP_SUSPICIOUS_VEC_INIT": (
        "CONTAINER_INITIALIZATION_MISMATCH",
        "Suspicious container initialization or memset trap",
    ),
    "CPP_MEMSET_TRAP": (
        "CONTAINER_INITIALIZATION_MISMATCH",
        "Suspicious container initialization or memset trap",
    ),
    "CPP_PASS_CONTAINER_BY_VALUE": (
        "UNINTENDED_CONTAINER_COPY_OR_ALLOC",
        "Large container copy by value or oversized allocation",
    ),
    "CPP_OVERSIZED_ALLOC": (
        "UNINTENDED_CONTAINER_COPY_OR_ALLOC",
        "Large container copy by value or oversized allocation",
    ),
    "CPP_SUSPICIOUS_NESTED_LOOP": (
        "NESTED_ITERATION_BOTTLENECK",
        "Quadratic nested iteration / repeated inner-loop work",
    ),
    "CPP_NESTED_LOOP_REVIEW": (
        "NESTED_ITERATION_BOTTLENECK",
        "Nested loop complexity review",
    ),
    "CPP_STRLEN_IN_LOOP": (
        "REPEATED_INNER_LOOP_WORK",
        "Repeated O(n) call inside loop condition",
    ),
    "CPP_SORT_INSIDE_LOOP": (
        "REPEATED_INNER_LOOP_WORK",
        "Repeated sorting inside loop body",
    ),
    "CPP_LINEAR_FIND_IN_LOOP": (
        "REPEATED_INNER_LOOP_WORK",
        "Linear search inside loop where indexed/hashed lookup fits",
    ),
    "CPP_RECURSION_NO_BASE": (
        "MISSING_RECURSIVE_BASE_CASE",
        "Recursive function missing explicit base-case return guard",
    ),
    "CPP_UNMEMOIZED_RECURSION": (
        "UNMEMOIZED_BRANCHING_RECURSION",
        "Multi-branch recursion without memoization",
    ),
    "CPP_ASSIGN_IN_CONDITION": (
        "ASSIGNMENT_IN_CONDITION",
        "Accidental assignment (=) inside conditional expression",
    ),
    "CPP_DIV_BY_ZERO": (
        "DIVISION_BY_ZERO_RISK",
        "Direct division by zero",
    ),
    "CPP_INTEGER_DIVISION_LOSS": (
        "INTEGER_DIVISION_TRUNCATION",
        "Integer division truncating precision before floating-point assignment",
    ),
    # Cross-language mappings (same structural pattern families as C++ where equivalent;
    # language-specific SubmissionMistake.rule_code values are preserved verbatim!)
    "PY_RANGE_PLUS_ONE": (
        "INCLUSIVE_UPPER_BOUND_INDEXING",
        "Inclusive upper-bound loop / off-by-one array indexing",
    ),
    "PY_MUTABLE_DEFAULT_ARG": (
        "PYTHON_MUTABLE_DEFAULT_STATE",
        "Mutable default argument shared across calls",
    ),
    "PY_NESTED_LIST_ALIASING": (
        "PYTHON_LIST_ROW_ALIASING",
        "Nested list multiplication creating shared row references",
    ),
    "PY_BARE_EXCEPT": (
        "BROAD_EXCEPTION_SWALLOW",
        "Bare except clause swallowing unexpected runtime errors",
    ),
    "PY_UNMEMOIZED_RECURSION": (
        "UNMEMOIZED_BRANCHING_RECURSION",
        "Multi-branch recursion without memoization",
    ),
    "PY_NESTED_LOOP_TLE": (
        "NESTED_ITERATION_BOTTLENECK",
        "Quadratic nested iteration / repeated inner-loop work",
    ),
    "JAVA_OFF_BY_ONE_BOUND": (
        "INCLUSIVE_UPPER_BOUND_INDEXING",
        "Inclusive upper-bound loop / off-by-one array indexing",
    ),
    "JAVA_INT_MUL_OVERFLOW": (
        "SIGNED_32BIT_ARITHMETIC_OVERFLOW",
        "32-bit signed multiplication or accumulation overflow",
    ),
    "JAVA_STRING_REF_EQUALITY": (
        "REFERENCE_EQUALITY_ON_STRING",
        "String compared via reference equality (== / !=) instead of .equals()",
    ),
    "JAVA_STRING_CONCAT_LOOP": (
        "QUADRATIC_STRING_CONCAT_LOOP",
        "Repeated String concatenation inside loop",
    ),
    "JAVA_SLOW_SCANNER": (
        "SLOW_COMPETITIVE_IO",
        "Slow Scanner input under tight time limit",
    ),
    "JAVA_NESTED_LOOP_TLE": (
        "NESTED_ITERATION_BOTTLENECK",
        "Quadratic nested iteration / repeated inner-loop work",
    ),
    "WA_PARTIAL_TESTS_EDGE_CASE": (
        "EXTREMAL_OR_BOUNDARY_EDGE_CASE",
        "Wrong answer after partial passes (extremal edge cases)",
    ),
    "NO_SOURCE_CODE_ATTACHED": (
        "INSUFFICIENT_DIAGNOSTIC_EVIDENCE",
        "Metadata-only submission without attached source code",
    ),
    "LANGUAGE_NOT_YET_SUPPORTED": (
        "INSUFFICIENT_DIAGNOSTIC_EVIDENCE",
        "Non-C++ submission awaiting language-specific AST analyzer",
    ),
    "STATIC_CLEAN_BUT_WA": (
        "INSUFFICIENT_DIAGNOSTIC_EVIDENCE",
        "Wrong answer with static C++ rules clean (problem-specific logic)",
    ),
}

KEEP_LITERALS = {"0", "1", "-1"}


def _canonical_ast_token(node_type: str, text: str) -> str:
    """Normalize concrete identifiers/constants while preserving structural operators."""
    if node_type in {"identifier", "field_identifier"}:
        return "VAR"
    if node_type in {"type_identifier", "primitive_type"}:
        return f"TYPE:{text}" if text in {"int", "long", "size_t", "bool"} else "TYPE_ID"
    if node_type == "number_literal":
        return f"LIT:{text}" if text in KEEP_LITERALS else "NUM"
    if node_type in {"string_literal", "char_literal"}:
        return "STR"
    return node_type


def normalize_cpp_ast_window(
    source_code: str | None,
    *,
    start_line: int | None = None,
    end_line: int | None = None,
    context_lines: int = 2,
    max_tokens: int = 40,
) -> tuple[list[str], str]:
    """
    Extract identifier-stripped canonical AST tokens around flagged lines and hash them.
    Returns (tokens[:max_tokens], sha256_hex).
    """
    if not source_code or not source_code.strip():
        return [], ""

    try:
        tree, source_bytes, lines = parse_cpp_ast(source_code)
    except UntrustedCodeValidationError:
        return [], ""

    low = max(1, (start_line or 1) - context_lines)
    high = min(len(lines) or 1, (end_line or start_line or len(lines)) + context_lines)

    tokens: list[str] = []

    def walk(node) -> None:
        if len(tokens) >= max_tokens:
            return
        row_start = node.start_point[0] + 1
        row_end = node.end_point[0] + 1
        if row_end < low or row_start > high:
            return

        if node.child_count == 0:
            snippet = source_bytes[node.start_byte : node.end_byte].decode(
                "utf-8", errors="ignore"
            ).strip()
            if snippet:
                tokens.append(_canonical_ast_token(node.type, snippet))
        else:
            if node.type in {
                "for_statement",
                "while_statement",
                "if_statement",
                "subscript_expression",
                "binary_expression",
                "call_expression",
                "function_definition",
            }:
                tokens.append(f"NODE:{node.type}")
            for child in node.children:
                walk(child)

    walk(tree.root_node)
    if not tokens:
        return [], ""
    digest = hashlib.sha256("|".join(tokens).encode("utf-8")).hexdigest()[:32]
    return tokens, digest


def infer_pattern_and_title(finding: SubmissionMistake) -> tuple[str, str]:
    """Determine canonical algorithmic pattern and readable title for a finding."""
    if finding.reclassified_category_id and finding.reclassified_category:
        cat = finding.reclassified_category
        return (
            f"USER_{cat.code}",
            f"{cat.name} (User-Classified)",
        )

    mapped = RULE_PATTERN_MAP.get(finding.rule_code.upper())
    if mapped:
        return mapped

    cat_name = finding.category.name if finding.category_id else finding.rule_code
    return (
        f"{finding.category.code}_{finding.rule_code}".upper()[:64],
        f"{cat_name}: {finding.rule_code}",
    )


def build_feature_vector(
    *,
    category_code: str,
    pattern: str,
    ast_tokens: list[str],
    verdict: str,
    concepts: list[str],
) -> dict[str, float]:
    """
    Build L2-normalized sparse feature vector matching docs/MISTAKE_FINGERPRINTING.md weights:
    category (0.35), algorithmic pattern (0.30), AST bigrams (0.20), verdict (0.10), concepts (0.05).
    """
    weights: dict[str, float] = {}
    weights[f"cat:{category_code}"] = 0.35
    weights[f"pat:{pattern}"] = 0.30

    if len(ast_tokens) >= 2:
        bigrams = [f"{ast_tokens[i]}->{ast_tokens[i + 1]}" for i in range(len(ast_tokens) - 1)]
        counts = Counter(bigrams)
        total = sum(counts.values()) or 1
        for bg, cnt in counts.items():
            weights[f"ast:{bg}"] = round(0.20 * (cnt / total), 6)

    if verdict:
        weights[f"verdict:{verdict}"] = 0.10

    clean_concepts = [c.strip().lower() for c in concepts if c and c.strip()]
    if clean_concepts:
        per_concept = 0.05 / len(set(clean_concepts))
        for c in set(clean_concepts):
            weights[f"concept:{c}"] = round(per_concept, 6)

    norm = math.sqrt(sum(v * v for v in weights.values()))
    if norm > 0:
        return {k: round(v / norm, 6) for k, v in weights.items()}
    return weights


def cosine_similarity(vec_a: dict[str, float], vec_b: dict[str, float]) -> float:
    """Compute exact cosine similarity between two sparse feature dictionaries."""
    if not vec_a or not vec_b:
        return 0.0
    if len(vec_a) > len(vec_b):
        vec_a, vec_b = vec_b, vec_a
    dot = sum(val * vec_b.get(k, 0.0) for k, val in vec_a.items())
    norm_a = math.sqrt(sum(v * v for v in vec_a.values()))
    norm_b = math.sqrt(sum(v * v for v in vec_b.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return round(dot / (norm_a * norm_b), 6)


def _derive_severity(
    *,
    category_code: str,
    occurrence_count: int,
    verdicts: list[str],
    confidence: float,
) -> str:
    if confidence < 0.40:
        return MistakeFingerprint.Severity.LOW
    if occurrence_count >= 4 or (occurrence_count >= 2 and category_code in {"BOUNDARY_CONDITIONS", "INTEGER_OVERFLOW", "MEMORY_MANAGEMENT"} and any(v in {"RE", "WA", "MLE"} for v in verdicts)):
        return MistakeFingerprint.Severity.HIGH
    if occurrence_count >= 2 or any(v in {"WA", "RE", "TLE", "MLE"} for v in verdicts):
        return MistakeFingerprint.Severity.MEDIUM
    return MistakeFingerprint.Severity.LOW


def _compute_independent_clean_attempts(
    fingerprint: MistakeFingerprint,
    failure_problem_ids: set[int],
) -> tuple[int, timezone.datetime | None]:
    """
    Count distinct accepted problems solved strictly AFTER fingerprint.last_seen_at
    that are NOT the failed problems themselves and share relevant concepts (when known).
    This enforces the anti-premature-resolution invariant.
    """
    ac_subs = (
        Submission.objects.filter(
            user_id=fingerprint.user_id,
            verdict=Submission.Verdict.AC,
            submitted_at__gt=fingerprint.last_seen_at,
        )
        .exclude(problem_id__in=failure_problem_ids)
        .select_related("problem")
        .order_by("submitted_at")
    )

    fp_concepts = {str(c).strip().lower() for c in (fingerprint.related_concepts or []) if str(c).strip()}
    clean_problem_ids: set[int] = set()
    latest_clean_at = None

    # Exclude any submission where a finding already mapped to this fingerprint
    relapsed_sub_ids = set(
        SubmissionMistake.objects.filter(fingerprint=fingerprint)
        .exclude(user_feedback_status=SubmissionMistake.FeedbackStatus.DISMISSED)
        .values_list("submission_id", flat=True)
    )

    for sub in ac_subs:
        if sub.id in relapsed_sub_ids:
            continue
        sub_tags = {str(t).strip().lower() for t in (sub.problem.raw_tags or []) if str(t).strip()}
        if fp_concepts and (not sub_tags or not (fp_concepts & sub_tags)):
            continue
        clean_problem_ids.add(sub.problem_id)
        latest_clean_at = sub.submitted_at

    return len(clean_problem_ids), latest_clean_at


def recompute_fingerprint_lifecycle(
    fingerprint: MistakeFingerprint,
    *,
    now: timezone.datetime | None = None,
) -> MistakeFingerprint:
    """Recompute occurrence metrics, independent clean streak, and lifecycle state."""
    ref_now = now or timezone.now()
    active_occurrences = list(
        SubmissionMistake.objects.filter(fingerprint=fingerprint)
        .exclude(user_feedback_status=SubmissionMistake.FeedbackStatus.DISMISSED)
        .select_related("submission__problem")
        .order_by("submission__submitted_at", "id")
    )

    if not active_occurrences:
        fingerprint.occurrence_count = 0
        fingerprint.distinct_problem_count = 0
        fingerprint.independent_clean_streak = 0
        fingerprint.lifecycle_status = MistakeFingerprint.LifecycleStatus.INSUFFICIENT_EVIDENCE
        fingerprint.save()
        return fingerprint

    sub_ids = {occ.submission_id for occ in active_occurrences}
    problem_ids = {occ.submission.problem_id for occ in active_occurrences}
    verdicts = sorted({occ.submission.verdict for occ in active_occurrences if occ.submission.verdict})
    concepts: list[str] = []
    for occ in active_occurrences:
        for tag in occ.submission.problem.raw_tags or []:
            tag_norm = str(tag).strip().lower()
            if tag_norm and tag_norm not in concepts:
                concepts.append(tag_norm)

    first_seen = min(occ.submission.submitted_at for occ in active_occurrences)
    last_seen = max(occ.submission.submitted_at for occ in active_occurrences)
    avg_conf = sum(float(occ.confidence) for occ in active_occurrences) / len(active_occurrences)

    fingerprint.occurrence_count = len(sub_ids)
    fingerprint.distinct_problem_count = len(problem_ids)
    fingerprint.verdict_contexts = verdicts
    fingerprint.related_concepts = concepts[:20]
    fingerprint.first_seen_at = first_seen
    fingerprint.last_seen_at = last_seen
    fingerprint.evidence_confidence = round(float(avg_conf), 3)

    clean_count, last_clean_at = _compute_independent_clean_attempts(fingerprint, problem_ids)
    fingerprint.independent_clean_streak = clean_count
    fingerprint.last_clean_attempt_at = last_clean_at

    days_since_last = (ref_now - last_seen) >= timedelta(days=MIN_DAYS_FOR_RESOLVED)

    if fingerprint.evidence_confidence < 0.40:
        next_status = MistakeFingerprint.LifecycleStatus.INSUFFICIENT_EVIDENCE
    elif clean_count >= MIN_CLEAN_FOR_RESOLVED and days_since_last:
        next_status = MistakeFingerprint.LifecycleStatus.RESOLVED
    elif clean_count >= MIN_CLEAN_FOR_IMPROVING:
        next_status = MistakeFingerprint.LifecycleStatus.IMPROVING
    elif fingerprint.manual_revision_marked:
        next_status = MistakeFingerprint.LifecycleStatus.UNDER_REVISION
    elif fingerprint.occurrence_count >= 2:
        next_status = MistakeFingerprint.LifecycleStatus.RECURRING
    else:
        next_status = MistakeFingerprint.LifecycleStatus.NEWLY_DETECTED

    fingerprint.lifecycle_status = next_status
    fingerprint.severity = _derive_severity(
        category_code=fingerprint.category.code,
        occurrence_count=fingerprint.occurrence_count,
        verdicts=verdicts,
        confidence=fingerprint.evidence_confidence,
    )
    fingerprint.save()

    # Maintain windowed history snapshots grouped by submission date
    MistakeHistorySnapshot.objects.filter(fingerprint=fingerprint).delete()
    occ_by_day: Counter = Counter(occ.submission.submitted_at.date() for occ in active_occurrences)
    for day, count in sorted(occ_by_day.items()):
        MistakeHistorySnapshot.objects.create(
            fingerprint=fingerprint,
            window_date=day,
            occurrences_in_window=count,
            independent_attempts_in_window=clean_count if day == last_seen.date() else 0,
            lifecycle_status=next_status,
        )

    return fingerprint


def _match_or_create_fingerprint(
    finding: SubmissionMistake,
) -> MistakeFingerprint:
    """Match a non-verdict finding to an existing MistakeFingerprint or create a new one."""
    submission = finding.submission
    user = submission.user
    eff_category: MistakeCategory = (
        finding.reclassified_category
        if finding.reclassified_category_id
        else finding.category
    )
    pattern, title = infer_pattern_and_title(finding)
    if submission.language == Submission.Language.CPP:
        tokens, ast_sig = normalize_cpp_ast_window(
            submission.source_code,
            start_line=finding.start_line,
            end_line=finding.end_line,
        )
    else:
        raw_snippet = str((finding.evidence_payload or {}).get("snippet") or "")
        tokens = [
            tok.lower()
            for tok in re.findall(r"[A-Za-z_]\w*|<=|>=|==|!=|<<|>>", raw_snippet)[:16]
        ]
        ast_sig = hashlib.sha256(
            f"{submission.language}::{pattern}::{' '.join(tokens)}".encode("utf-8")
        ).hexdigest()[:64]

    finding.algorithmic_pattern = pattern
    finding.ast_signature = ast_sig

    concepts = [str(t).strip().lower() for t in (submission.problem.raw_tags or []) if str(t).strip()]
    vec = build_feature_vector(
        category_code=eff_category.code,
        pattern=pattern,
        ast_tokens=tokens,
        verdict=submission.verdict,
        concepts=concepts,
    )
    canonical_key = f"{eff_category.code}::{pattern}"[:128]
    fp_hash = hashlib.sha256(f"{user.id}::{canonical_key}".encode("utf-8")).hexdigest()[:64]

    # 1. Exact deterministic key match for this learner (note: still allow rebuild to find row)
    existing = MistakeFingerprint.objects.filter(
        user=user,
        canonical_key=canonical_key,
    ).first()

    # 2. Cosine similarity match across same-category active fingerprints
    if existing is None:
        candidates = MistakeFingerprint.objects.filter(
            user=user,
            category=eff_category,
            is_dismissed=False,
        )
        best_score = 0.0
        best_fp = None
        for cand in candidates:
            score = cosine_similarity(vec, cand.feature_vector or {})
            if score >= COSINE_MERGE_THRESHOLD and score > best_score:
                best_score = score
                best_fp = cand
        existing = best_fp

    if existing is None:
        initial_status = (
            MistakeFingerprint.LifecycleStatus.INSUFFICIENT_EVIDENCE
            if finding.confidence < 0.40
            else MistakeFingerprint.LifecycleStatus.NEWLY_DETECTED
        )
        existing = MistakeFingerprint.objects.create(
            user=user,
            category=eff_category,
            canonical_key=canonical_key,
            fingerprint_hash=fp_hash,
            title=title[:160],
            algorithmic_pattern=pattern,
            feature_vector=vec,
            normalized_ast_tokens=tokens,
            related_concepts=concepts[:20],
            verdict_contexts=[submission.verdict] if submission.verdict else [],
            lifecycle_status=initial_status,
            evidence_confidence=finding.confidence,
            occurrence_count=1,
            distinct_problem_count=1,
            first_seen_at=submission.submitted_at,
            last_seen_at=submission.submitted_at,
        )
    else:
        # Clear manual revision flag only if a brand-new recurrence happens later
        if (
            existing.manual_revision_marked
            and submission.submitted_at > existing.last_seen_at
            and submission.problem_id not in set(
                SubmissionMistake.objects.filter(fingerprint=existing).values_list(
                    "submission__problem_id", flat=True
                )
            )
        ):
            existing.manual_revision_marked = False
        if not existing.normalized_ast_tokens and tokens:
            existing.normalized_ast_tokens = tokens
        existing.feature_vector = vec
        existing.save(
            update_fields=[
                "manual_revision_marked",
                "normalized_ast_tokens",
                "feature_vector",
                "updated_at",
            ]
        )

    finding.fingerprint = existing
    finding.save(update_fields=["fingerprint", "algorithmic_pattern", "ast_signature"])
    return existing


# Higher-level cross-language structural concept identifiers.
# Equivalent bugs across C++, Python, and Java map to the SAME structural concept while
# keeping distinct concepts (e.g. binary search vs array traversal) strictly separate.
RULE_STRUCTURAL_CONCEPT_MAP: dict[str, str] = {
    "CPP_OFF_BY_ONE_LOOP": "ARRAY_TRAVERSAL_UPPER_BOUND",
    "CPP_OOB_INDEX": "ARRAY_TRAVERSAL_UPPER_BOUND",
    "PY_RANGE_PLUS_ONE": "ARRAY_TRAVERSAL_UPPER_BOUND",
    "JAVA_OFF_BY_ONE_BOUND": "ARRAY_TRAVERSAL_UPPER_BOUND",
    "CPP_BSEARCH_INFINITE_LOOP": "BINARY_SEARCH_TERMINATION",
    "CPP_INFINITE_LOOP_RISK": "LOOP_TERMINATION_GUARD",
    "CPP_INT_MUL_OVERFLOW": "INTEGER_OVERFLOW_32BIT",
    "CPP_INT_SHIFT_OVERFLOW": "INTEGER_OVERFLOW_32BIT",
    "CPP_ACCUMULATE_INT_OVERFLOW": "INTEGER_OVERFLOW_32BIT",
    "JAVA_INT_MUL_OVERFLOW": "INTEGER_OVERFLOW_32BIT",
    "CPP_UNINIT_VAR": "UNINITIALIZED_VARIABLE",
    "CPP_MEMSET_TRAP": "CONTAINER_INITIALIZATION",
    "CPP_SUSPICIOUS_VEC_INIT": "CONTAINER_INITIALIZATION",
    "CPP_MISSING_RETURN": "MISSING_RETURN_PATH",
    "CPP_ASSIGN_IN_CONDITION": "ASSIGNMENT_IN_CONDITION",
    "CPP_DIV_BY_ZERO": "DIVISION_BY_ZERO",
    "CPP_INTEGER_DIVISION_LOSS": "INTEGER_DIVISION_PRECISION",
    "CPP_SUSPICIOUS_NESTED_LOOP": "NESTED_LOOP_COMPLEXITY",
    "CPP_NESTED_LOOP_REVIEW": "NESTED_LOOP_COMPLEXITY",
    "PY_NESTED_LOOP_TLE": "NESTED_LOOP_COMPLEXITY",
    "JAVA_NESTED_LOOP_TLE": "NESTED_LOOP_COMPLEXITY",
    "CPP_STRLEN_IN_LOOP": "REPEATED_INNER_LOOP_COMPUTE",
    "CPP_SORT_INSIDE_LOOP": "REPEATED_INNER_LOOP_COMPUTE",
    "CPP_LINEAR_FIND_IN_LOOP": "LINEAR_LOOKUP_IN_LOOP",
    "CPP_RECURSION_NO_BASE": "MISSING_RECURSIVE_BASE_CASE",
    "CPP_UNMEMOIZED_RECURSION": "UNMEMOIZED_BRANCHING_RECURSION",
    "PY_UNMEMOIZED_RECURSION": "UNMEMOIZED_BRANCHING_RECURSION",
    "CPP_PASS_CONTAINER_BY_VALUE": "UNINTENDED_COPY_OR_ALLOC",
    "CPP_OVERSIZED_ALLOC": "UNINTENDED_COPY_OR_ALLOC",
    "JAVA_STRING_CONCAT_LOOP": "UNINTENDED_COPY_OR_ALLOC",
    "JAVA_STRING_REF_EQUALITY": "STRING_REFERENCE_EQUALITY",
    "JAVA_SLOW_SCANNER": "SLOW_INPUT_OUTPUT",
    "PY_MUTABLE_DEFAULT_ARG": "MUTABLE_DEFAULT_ARGUMENT",
    "PY_NESTED_LIST_ALIASING": "NESTED_LIST_ALIASING",
    "PY_BARE_EXCEPT": "BROAD_EXCEPTION_SWALLOW",
}


def structural_concept_for_rule(rule_code: str) -> str:
    """Return shared cross-language structural concept identifier for a rule code."""
    rc = (rule_code or "").upper()
    return RULE_STRUCTURAL_CONCEPT_MAP.get(rc, rc or "UNCLASSIFIED")


def aggregate_cross_language_concepts(user) -> list[dict]:
    """
    Higher-level cross-language mistake aggregation for one learner.
    Preserves historical rule_code, fingerprints, dismissed items, and user isolation.
    Deduplicates occurrence counts by unique submission_id per structural concept.
    """
    rows = (
        SubmissionMistake.objects.filter(submission__user=user)
        .exclude(category__is_verdict_category=True)
        .exclude(user_feedback_status=SubmissionMistake.FeedbackStatus.DISMISSED)
        .exclude(epistemic_layer=EpistemicLayer.OPTIMIZATION_OPPORTUNITY)
        .exclude(fingerprint__is_dismissed=True)
        .select_related("category", "submission", "fingerprint")
    )
    groups: dict[str, dict] = {}
    for m in rows:
        if m.confidence < 0.65:
            continue
        concept_id = structural_concept_for_rule(m.rule_code)
        g = groups.setdefault(
            concept_id,
            {
                "structural_concept": concept_id,
                "category_code": m.category.code,
                "languages": set(),
                "rule_codes": set(),
                "submission_ids": set(),
                "problem_ids": set(),
                "fingerprint_ids": set(),
            },
        )
        g["languages"].add(m.submission.language)
        g["rule_codes"].add(m.rule_code)
        g["submission_ids"].add(m.submission_id)
        g["problem_ids"].add(m.submission.problem_id)
        if m.fingerprint_id:
            g["fingerprint_ids"].add(m.fingerprint_id)

    result = [
        {
            "structural_concept": g["structural_concept"],
            "category_code": g["category_code"],
            "languages": sorted(g["languages"]),
            "rule_codes": sorted(g["rule_codes"]),
            "occurrence_count": len(g["submission_ids"]),
            "distinct_problem_count": len(g["problem_ids"]),
            "fingerprint_ids": sorted(g["fingerprint_ids"]),
            "is_cross_language": len(g["languages"]) > 1,
        }
        for g in groups.values()
    ]
    result.sort(key=lambda r: (-r["occurrence_count"], -r["distinct_problem_count"], r["structural_concept"]))
    return result


def is_advisory_finding(epistemic_layer: str, confidence: float) -> bool:
    """True when a finding is an optional advisory suggestion rather than a probable/confirmed bug."""
    return (
        epistemic_layer == EpistemicLayer.OPTIMIZATION_OPPORTUNITY
        or float(confidence or 0.0) < 0.65
    )


def update_memory_for_submission(
    submission: Submission,
    *,
    now: timezone.datetime | None = None,
) -> list[MistakeFingerprint]:
    """
    Link probable/confirmed findings from a submission into MistakeFingerprints and
    evaluate whether clean AC submissions advance independent improvement streaks.
    Optional advisory / low-confidence optimization suggestions never create recurring
    mistake weaknesses or penalize mastery.
    """
    touched_ids: set[int] = set()
    findings = (
        SubmissionMistake.objects.filter(submission=submission)
        .select_related("category", "reclassified_category", "submission__problem", "submission__user")
    )

    with transaction.atomic():
        for finding in findings:
            if finding.category.is_verdict_category:
                continue
            if finding.user_feedback_status == SubmissionMistake.FeedbackStatus.DISMISSED:
                continue
            # Step 7: Protect personal learning memory from advisory/optional suggestions
            # and from speculative low-confidence warnings on accepted submissions.
            # Note: non-AC UNKNOWN_INSUFFICIENT_EVIDENCE records remain trackable for manual
            # reclassification with lifecycle_status="insufficient_evidence" (never RECURRING).
            if finding.epistemic_layer == EpistemicLayer.OPTIMIZATION_OPPORTUNITY:
                continue
            if submission.verdict == Submission.Verdict.AC and float(finding.confidence) < 0.65:
                continue
            fp = _match_or_create_fingerprint(finding)
            touched_ids.add(fp.id)

        # If this is an AC submission, also re-evaluate user's existing fingerprints
        # so independent clean attempts update improving / resolved streaks!
        if submission.verdict == Submission.Verdict.AC:
            existing_ids = MistakeFingerprint.objects.filter(
                user=submission.user,
                is_dismissed=False,
            ).values_list("id", flat=True)
            touched_ids.update(existing_ids)

        updated: list[MistakeFingerprint] = []
        for fp in MistakeFingerprint.objects.filter(id__in=touched_ids).select_related("category"):
            updated.append(recompute_fingerprint_lifecycle(fp, now=now))
        return updated


def rebuild_user_memory(user, *, now: timezone.datetime | None = None) -> list[MistakeFingerprint]:
    """
    Deterministically rebuild derived MistakeFingerprint metrics for a user while
    preserving fingerprint PKs, foreign-key associations, and user overrides
    (is_dismissed, user_note, manual_revision_marked).
    """
    with transaction.atomic():
        existing_fps = list(MistakeFingerprint.objects.filter(user=user))
        overrides_by_id = {
            fp.id: (fp.is_dismissed, fp.user_note, fp.manual_revision_marked)
            for fp in existing_fps
        }

        SubmissionMistake.objects.filter(submission__user=user).update(
            fingerprint=None,
            algorithmic_pattern="",
            ast_signature="",
        )

        # Reset derived metrics in place instead of deleting rows so FKs and overrides survive.
        if existing_fps:
            MistakeFingerprint.objects.filter(user=user).update(
                occurrence_count=0,
                distinct_problem_count=0,
                independent_clean_streak=0,
                related_concepts=[],
                verdict_contexts=[],
                last_clean_attempt_at=None,
            )

        ordered_subs: Iterable[Submission] = (
            Submission.objects.filter(user=user)
            .select_related("problem")
            .order_by("submitted_at", "id")
        )
        for sub in ordered_subs:
            update_memory_for_submission(sub, now=now)

        # Restore snapshotted user overrides so chronological replay never clears them.
        for fp_id, (was_dismissed, old_note, was_manual_rev) in overrides_by_id.items():
            fp = MistakeFingerprint.objects.filter(id=fp_id, user=user).first()
            if fp is None:
                continue
            changed_fields: list[str] = []
            if fp.is_dismissed != was_dismissed:
                fp.is_dismissed = was_dismissed
                changed_fields.append("is_dismissed")
            if fp.user_note != old_note:
                fp.user_note = old_note
                changed_fields.append("user_note")
            if fp.manual_revision_marked != was_manual_rev:
                fp.manual_revision_marked = was_manual_rev
                changed_fields.append("manual_revision_marked")
            if changed_fields:
                fp.save(update_fields=[*changed_fields, "updated_at"])
            if not fp.occurrences.exists():
                if not (fp.is_dismissed or fp.user_note or fp.manual_revision_marked):
                    fp.delete()
            else:
                recompute_fingerprint_lifecycle(fp, now=now)

    return list(
        MistakeFingerprint.objects.filter(user=user)
        .select_related("category")
        .order_by("-occurrence_count", "-last_seen_at", "id")
    )
