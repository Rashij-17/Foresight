"""Seed definitions for Foresight's structured mistake taxonomy."""

from .models import EpistemicLayer, MistakeCategory

SEED_MISTAKE_CATEGORIES: list[dict] = [
    # Confirmed Platform Verdicts
    {
        "code": "VERDICT_WA",
        "name": "Wrong Answer (Platform Verdict)",
        "default_layer": EpistemicLayer.CONFIRMED_VERDICT,
        "is_verdict_category": True,
        "description": "Platform judge reported Wrong Answer on one or more test cases.",
    },
    {
        "code": "VERDICT_TLE",
        "name": "Time Limit Exceeded (Platform Verdict)",
        "default_layer": EpistemicLayer.CONFIRMED_VERDICT,
        "is_verdict_category": True,
        "description": "Platform judge reported execution exceeded time limit.",
    },
    {
        "code": "VERDICT_MLE",
        "name": "Memory Limit Exceeded (Platform Verdict)",
        "default_layer": EpistemicLayer.CONFIRMED_VERDICT,
        "is_verdict_category": True,
        "description": "Platform judge reported memory consumption exceeded limit.",
    },
    {
        "code": "VERDICT_RE",
        "name": "Runtime Error (Platform Verdict)",
        "default_layer": EpistemicLayer.CONFIRMED_VERDICT,
        "is_verdict_category": True,
        "description": "Platform judge reported abnormal runtime termination (e.g. SIGSEGV, SIGFPE).",
    },
    {
        "code": "VERDICT_CE",
        "name": "Compilation Error (Platform Verdict)",
        "default_layer": EpistemicLayer.CONFIRMED_VERDICT,
        "is_verdict_category": True,
        "description": "Platform judge reported compilation failure.",
    },
    # Core Root-Cause, Static & Conceptual Categories
    {
        "code": "ALGORITHM_SELECTION",
        "name": "Algorithm Selection",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Chosen algorithmic strategy conflicts with problem constraints or structure.",
    },
    {
        "code": "COMPLEXITY",
        "name": "Time & Space Complexity",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Loop nesting, unmemoized recursion, or redundant work causes asymptotic bottlenecks.",
    },
    {
        "code": "DATA_STRUCTURE_SELECTION",
        "name": "Data Structure Selection",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Suboptimal container choice (e.g. linear scans where indexed lookup/heap fits).",
    },
    {
        "code": "EDGE_CASES",
        "name": "Edge Cases",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Missing handling for empty, zero, single-element, negative, or extremal inputs.",
    },
    {
        "code": "LOGICAL_ERROR",
        "name": "Logical Errors",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Flawed state updates, loop progress, or condition logic.",
    },
    {
        "code": "IMPLEMENTATION_ERROR",
        "name": "Implementation Errors",
        "default_layer": EpistemicLayer.STATIC_FINDING,
        "is_verdict_category": False,
        "description": "Language/coding bugs such as missing returns or faulty comparators.",
    },
    {
        "code": "INITIALIZATION",
        "name": "Initialization",
        "default_layer": EpistemicLayer.STATIC_FINDING,
        "is_verdict_category": False,
        "description": "Uninitialized variables, memset traps, or mis-sized containers.",
    },
    {
        "code": "BOUNDARY_CONDITIONS",
        "name": "Boundary Conditions",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Off-by-one loop limits, out-of-bounds indexing, or binary-search bound bugs.",
    },
    {
        "code": "RECURSION",
        "name": "Recursion",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Missing base cases, unbounded recursion depth, or unmemoized branching.",
    },
    {
        "code": "INTEGER_OVERFLOW",
        "name": "Integer Overflow",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "32-bit signed arithmetic or bit-shift overflow risks.",
    },
    {
        "code": "MEMORY_MANAGEMENT",
        "name": "Memory Management",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Oversized allocations or unnecessary deep container copies.",
    },
    {
        "code": "CONCEPTUAL_UNDERSTANDING",
        "name": "Conceptual Understanding",
        "default_layer": EpistemicLayer.CONCEPTUAL_GAP,
        "is_verdict_category": False,
        "description": "Recurring conceptual confusion observed across problems.",
    },
    {
        "code": "UNKNOWN_INSUFFICIENT_EVIDENCE",
        "name": "Unknown / Insufficient Evidence",
        "default_layer": EpistemicLayer.INFERRED_ROOT_CAUSE,
        "is_verdict_category": False,
        "description": "Available code or metadata is insufficient to assert a specific root cause honestly.",
    },
]


def ensure_mistake_categories_seeded() -> dict[str, MistakeCategory]:
    """Idempotently ensure all taxonomy categories exist and return code->instance map."""
    existing = {cat.code: cat for cat in MistakeCategory.objects.all()}
    for item in SEED_MISTAKE_CATEGORIES:
        if item["code"] not in existing:
            cat, _ = MistakeCategory.objects.get_or_create(
                code=item["code"],
                defaults={
                    "name": item["name"],
                    "default_layer": item["default_layer"],
                    "is_verdict_category": item["is_verdict_category"],
                    "description": item["description"],
                },
            )
            existing[cat.code] = cat
    return existing
