"""
Contest-gated pre-submit risk checker (Phase 13 / Module K).

Statically inspects draft code before submission and cross-references
the learner's own active MistakeFingerprint memory to surface non-spoiler
preventive checklists (never confirmed bugs, never full solutions).
"""

from __future__ import annotations

from typing import Any

from analysis.engine.multi_lang import run_java_static_pipeline, run_python_static_pipeline
from analysis.models import MistakeFingerprint
from analysis.services import run_cpp_static_pipeline
from knowledge.taxonomy import normalize_tags_to_concept_slugs
from submissions.models import MAX_SOURCE_CODE_BYTES


class ContestLockoutError(Exception):
    """Raised when pre-submit prevention alerts are requested during a live contest."""


def _severity_score(fp: MistakeFingerprint, direct_match: bool) -> int:
    base = 2 if direct_match else 1
    if fp.lifecycle_status == MistakeFingerprint.LifecycleStatus.RECURRING:
        base += 2
    elif fp.lifecycle_status == MistakeFingerprint.LifecycleStatus.UNDER_REVISION:
        base += 1
    return base


def check_pre_submit_risk(
    user,
    *,
    source_code: str,
    tags: list[str] | None = None,
    language: str = "cpp",
    is_contest_active: bool = False,
) -> dict[str, Any]:
    if is_contest_active:
        raise ContestLockoutError(
            "Pre-submit mistake prevention alerts are disabled during live contests for fair play."
        )

    code = source_code or ""
    if len(code.encode("utf-8")) > MAX_SOURCE_CODE_BYTES:
        raise ValueError("Source code exceeds the 100 KB static inspection cap.")

    concept_slugs = set(normalize_tags_to_concept_slugs(tags or []))

    # Run fast deterministic C++ static pipeline (no execution, safe fallback)
    detected_categories: dict[str, list[dict[str, Any]]] = {}
    tools_used: list[str] = []
    static_count = 0
    if language in {"cpp", "python", "java"} and code.strip():
        try:
            if language == "python":
                pipeline_res = run_python_static_pipeline(code, verdict="WA")
            elif language == "java":
                pipeline_res = run_java_static_pipeline(code, verdict="WA")
            else:
                pipeline_res = run_cpp_static_pipeline(code, verdict="WA")
            tools_used = list(getattr(pipeline_res, "tools_used", []) or [])
            findings = getattr(pipeline_res, "findings", None) or (
                pipeline_res.get("findings", []) if isinstance(pipeline_res, dict) else []
            )
            for f in findings:
                if isinstance(f, dict):
                    cat_code = str(f.get("category_code", ""))
                    line_no = f.get("start_line")
                    msg = str(f.get("explanation", ""))
                    action = str(f.get("corrective_action", ""))
                else:
                    cat_code = str(getattr(f, "category_code", ""))
                    line_no = getattr(f, "start_line", None)
                    msg = str(getattr(f, "explanation", ""))
                    action = str(getattr(f, "corrective_action", ""))
                if not cat_code:
                    continue
                static_count += 1
                detected_categories.setdefault(cat_code, []).append(
                    {"line": line_no, "explanation": msg, "corrective_action": action}
                )
        except Exception:
            # Degrade gracefully to concept/history-only alerts
            pass

    active_fps = list(
        MistakeFingerprint.objects.filter(
            user=user,
            is_dismissed=False,
            lifecycle_status__in=[
                MistakeFingerprint.LifecycleStatus.RECURRING,
                MistakeFingerprint.LifecycleStatus.UNDER_REVISION,
                MistakeFingerprint.LifecycleStatus.NEWLY_DETECTED,
            ],
        )
        .select_related("category")
        .order_by("-occurrence_count", "-last_seen_at")
    )

    alerts: list[dict[str, Any]] = []
    seen_categories: set[str] = set()

    for fp in active_fps:
        cat_code = fp.category.code if fp.category_id else ""
        cat_name = fp.category.name if fp.category_id else "Recurring Pattern"
        raw_fp_concepts = [str(c).strip().lower() for c in (fp.related_concepts or []) if str(c).strip()]
        fp_concepts = set(raw_fp_concepts) | set(normalize_tags_to_concept_slugs(raw_fp_concepts))

        direct_hits = detected_categories.get(cat_code, [])
        concept_overlap = sorted(concept_slugs & fp_concepts)

        if direct_hits:
            first_hit = direct_hits[0]
            line_note = f" near line {first_hit['line']}" if first_hit.get("line") else ""
            alerts.append(
                {
                    "fingerprint_id": fp.id,
                    "category_code": cat_code,
                    "category_name": cat_name,
                    "match_type": "direct_code_pattern",
                    "risk": "high",
                    "line": first_hit.get("line"),
                    "occurrence_count": fp.occurrence_count,
                    "message": (
                        f"Pre-Submit Risk Alert (Historical Pattern, Not a Confirmed Bug): "
                        f"You have {fp.occurrence_count} {fp.lifecycle_status.replace('_', ' ')} "
                        f"{cat_code} finding(s), and this draft shows a similar pattern{line_note}."
                    ),
                    "checklist_tip": first_hit.get("corrective_action")
                    or f"Double-check {cat_name.lower()} before submitting.",
                    "is_confirmed_bug": False,
                    "_score": _severity_score(fp, direct_match=True),
                }
            )
            seen_categories.add(cat_code)
        elif concept_overlap:
            alerts.append(
                {
                    "fingerprint_id": fp.id,
                    "category_code": cat_code,
                    "category_name": cat_name,
                    "match_type": "concept_history",
                    "risk": "moderate",
                    "line": None,
                    "occurrence_count": fp.occurrence_count,
                    "message": (
                        f"Historical reminder: {cat_name} ({fp.occurrence_count}x) often occurs on "
                        f"{', '.join(c.replace('-', ' ') for c in concept_overlap)} problems."
                    ),
                    "checklist_tip": f"Verify boundary/edge assumptions tied to {fp.title} before submitting.",
                    "is_confirmed_bug": False,
                    "_score": _severity_score(fp, direct_match=False),
                }
            )
            seen_categories.add(cat_code)

    # Also surface static draft warnings even if no matching historical fingerprint exists yet
    for cat_code, hits in detected_categories.items():
        if cat_code in seen_categories:
            continue
        first_hit = hits[0]
        line_note = f" near line {first_hit['line']}" if first_hit.get("line") else ""
        alerts.append(
            {
                "fingerprint_id": None,
                "category_code": cat_code,
                "category_name": cat_code.replace("_", " ").title(),
                "match_type": "static_draft_check",
                "risk": "moderate",
                "line": first_hit.get("line"),
                "occurrence_count": 0,
                "message": f"Static draft check flagged a potential {cat_code} risk{line_note}.",
                "checklist_tip": first_hit.get("corrective_action") or first_hit.get("explanation", ""),
                "is_confirmed_bug": False,
                "_score": 2,
            }
        )

    alerts.sort(key=lambda a: (-a["_score"], -a["occurrence_count"]))
    for a in alerts:
        a.pop("_score", None)

    if any(a["risk"] == "high" for a in alerts):
        risk_level = "high"
    elif alerts:
        risk_level = "moderate"
    else:
        risk_level = "low"

    return {
        "contest_lockout_active": False,
        "risk_level": risk_level,
        "static_findings_count": static_count,
        "tools_used": tools_used,
        "alert_count": len(alerts),
        "alerts": alerts[:8],
    }
