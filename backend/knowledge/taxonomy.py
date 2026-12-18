"""Seed definitions for Foresight's 18 canonical DSA concepts, prerequisite DAG, and tag mapping."""

from __future__ import annotations

from typing import Iterable

from submissions.models import Problem

from .models import Concept, ConceptPrerequisite, ProblemConcept

SEED_CONCEPTS: list[dict] = [
    # Tier 1 — Foundations
    {
        "slug": "arrays",
        "name": "Arrays & Prefix Techniques",
        "group_name": "Tier 1 — Foundations",
        "difficulty_tier": 1,
        "description": "Contiguous sequence indexing, prefix sums, difference arrays, and in-place scans.",
    },
    {
        "slug": "strings",
        "name": "Strings & Parsing",
        "group_name": "Tier 1 — Foundations",
        "difficulty_tier": 1,
        "description": "Character manipulation, frequency counting, palindromes, and pattern matching.",
    },
    {
        "slug": "hashing",
        "name": "Hashing & Maps",
        "group_name": "Tier 1 — Foundations",
        "difficulty_tier": 1,
        "description": "O(1) lookup tables, frequency maps, and collision-safe keying.",
    },
    {
        "slug": "math-number-theory",
        "name": "Math & Number Theory",
        "group_name": "Tier 1 — Foundations",
        "difficulty_tier": 1,
        "description": "Modular arithmetic, GCD, primes, combinatorics, and overflow safety.",
    },
    # Tier 2 — Linear & Search Patterns
    {
        "slug": "two-pointers",
        "name": "Two Pointers",
        "group_name": "Tier 2 — Linear & Search Patterns",
        "difficulty_tier": 2,
        "description": "Converging or fast/slow index scans over sorted or monotonic sequences.",
    },
    {
        "slug": "sliding-window",
        "name": "Sliding Window",
        "group_name": "Tier 2 — Linear & Search Patterns",
        "difficulty_tier": 2,
        "description": "Fixed and variable-size contiguous window invariants.",
    },
    {
        "slug": "binary-search",
        "name": "Binary Search & Search on Answer",
        "group_name": "Tier 2 — Linear & Search Patterns",
        "difficulty_tier": 2,
        "description": "Monotonic predicate search, lower/upper bounds, and termination invariants.",
    },
    {
        "slug": "sorting-greedy",
        "name": "Sorting & Greedy",
        "group_name": "Tier 2 — Linear & Search Patterns",
        "difficulty_tier": 2,
        "description": "Exchange arguments, interval scheduling, custom comparators, and ordering.",
    },
    # Tier 3 — Core Data Structures
    {
        "slug": "linked-lists",
        "name": "Linked Lists",
        "group_name": "Tier 3 — Core Data Structures",
        "difficulty_tier": 3,
        "description": "Pointer rewiring, cycle detection, and sentinel head patterns.",
    },
    {
        "slug": "stacks",
        "name": "Stacks & Monotonic Stacks",
        "group_name": "Tier 3 — Core Data Structures",
        "difficulty_tier": 3,
        "description": "LIFO evaluation, bracket matching, and next-greater-element spans.",
    },
    {
        "slug": "queues",
        "name": "Queues & Deques",
        "group_name": "Tier 3 — Core Data Structures",
        "difficulty_tier": 3,
        "description": "FIFO scheduling, BFS frontiers, and monotonic deque extrema.",
    },
    {
        "slug": "heaps",
        "name": "Heaps & Priority Queues",
        "group_name": "Tier 3 — Core Data Structures",
        "difficulty_tier": 3,
        "description": "Top-K tracking, two-heap medians, and greedy priority extraction.",
    },
    {
        "slug": "trees",
        "name": "Trees & Traversals",
        "group_name": "Tier 3 — Core Data Structures",
        "difficulty_tier": 3,
        "description": "Binary trees, BSTs, LCA, tree DP foundations, and recursive depth invariants.",
    },
    # Tier 4 — Paradigms & Advanced
    {
        "slug": "recursion",
        "name": "Recursion & Divide and Conquer",
        "group_name": "Tier 4 — Paradigms & Advanced",
        "difficulty_tier": 4,
        "description": "Base-case termination, subproblem splitting, and call-stack state.",
    },
    {
        "slug": "backtracking",
        "name": "Backtracking & Combinatorial Search",
        "group_name": "Tier 4 — Paradigms & Advanced",
        "difficulty_tier": 4,
        "description": "Constraint pruning, permutation/subset state exploration, and undo steps.",
    },
    {
        "slug": "graphs",
        "name": "Graphs & Shortest Paths",
        "group_name": "Tier 4 — Paradigms & Advanced",
        "difficulty_tier": 4,
        "description": "BFS, DFS, topological sort, DSU, Dijkstra, and cycle handling.",
    },
    {
        "slug": "dynamic-programming",
        "name": "Dynamic Programming",
        "group_name": "Tier 4 — Paradigms & Advanced",
        "difficulty_tier": 4,
        "description": "State definition, transitions, memoization, and space compression.",
    },
    {
        "slug": "bit-manipulation",
        "name": "Bit Manipulation & Bitmasks",
        "group_name": "Tier 4 — Paradigms & Advanced",
        "difficulty_tier": 4,
        "description": "Bitwise masks, XOR invariants, and safe 64-bit shift widths.",
    },
]

PREREQUISITE_EDGES: list[tuple[str, str, float]] = [
    ("two-pointers", "arrays", 1.0),
    ("two-pointers", "sorting-greedy", 0.7),
    ("sliding-window", "arrays", 1.0),
    ("sliding-window", "two-pointers", 0.9),
    ("sliding-window", "hashing", 0.7),
    ("binary-search", "arrays", 1.0),
    ("binary-search", "sorting-greedy", 0.7),
    ("stacks", "arrays", 0.8),
    ("queues", "arrays", 0.7),
    ("queues", "linked-lists", 0.5),
    ("heaps", "arrays", 0.8),
    ("heaps", "trees", 0.8),
    ("trees", "recursion", 1.0),
    ("trees", "queues", 0.6),
    ("backtracking", "recursion", 1.0),
    ("graphs", "trees", 0.9),
    ("graphs", "queues", 0.9),
    ("graphs", "recursion", 0.8),
    ("dynamic-programming", "recursion", 1.0),
    ("dynamic-programming", "arrays", 0.8),
    ("dynamic-programming", "math-number-theory", 0.5),
]

# Deterministic platform tag -> canonical concept slug aliases
TAG_TO_CONCEPT_ALIASES: dict[str, str] = {
    "array": "arrays",
    "arrays": "arrays",
    "implementation": "arrays",
    "prefix sum": "arrays",
    "prefix-sum": "arrays",
    "matrices": "arrays",
    "string": "strings",
    "strings": "strings",
    "hash table": "hashing",
    "hashing": "hashing",
    "hash-table": "hashing",
    "math": "math-number-theory",
    "number theory": "math-number-theory",
    "number-theory": "math-number-theory",
    "combinatorics": "math-number-theory",
    "probabilities": "math-number-theory",
    "two pointers": "two-pointers",
    "two-pointers": "two-pointers",
    "sliding window": "sliding-window",
    "sliding-window": "sliding-window",
    "binary search": "binary-search",
    "binary-search": "binary-search",
    "ternary search": "binary-search",
    "greedy": "sorting-greedy",
    "sortings": "sorting-greedy",
    "sorting": "sorting-greedy",
    "sorting-greedy": "sorting-greedy",
    "linked list": "linked-lists",
    "linked-lists": "linked-lists",
    "linked-list": "linked-lists",
    "stack": "stacks",
    "stacks": "stacks",
    "monotonic stack": "stacks",
    "queue": "queues",
    "queues": "queues",
    "heap": "heaps",
    "heaps": "heaps",
    "heap (priority queue)": "heaps",
    "priority queue": "heaps",
    "tree": "trees",
    "trees": "trees",
    "binary tree": "trees",
    "binary search tree": "trees",
    "recursion": "recursion",
    "divide and conquer": "recursion",
    "backtracking": "backtracking",
    "graph": "graphs",
    "graphs": "graphs",
    "dfs and similar": "graphs",
    "depth-first search": "graphs",
    "breadth-first search": "graphs",
    "shortest paths": "graphs",
    "dsu": "graphs",
    "union find": "graphs",
    "dp": "dynamic-programming",
    "dynamic programming": "dynamic-programming",
    "dynamic-programming": "dynamic-programming",
    "bitmasks": "bit-manipulation",
    "bit manipulation": "bit-manipulation",
    "bit-manipulation": "bit-manipulation",
}


def ensure_concepts_seeded() -> dict[str, Concept]:
    """Idempotently seed all 18 canonical concepts and prerequisite DAG edges."""
    concepts_by_slug = {c.slug: c for c in Concept.objects.all()}
    for item in SEED_CONCEPTS:
        if item["slug"] not in concepts_by_slug:
            obj, _ = Concept.objects.get_or_create(
                slug=item["slug"],
                defaults={
                    "name": item["name"],
                    "group_name": item["group_name"],
                    "difficulty_tier": item["difficulty_tier"],
                    "description": item["description"],
                },
            )
            concepts_by_slug[obj.slug] = obj

    existing_edges = set(
        ConceptPrerequisite.objects.values_list("concept__slug", "prerequisite__slug")
    )
    for concept_slug, prereq_slug, weight in PREREQUISITE_EDGES:
        if (concept_slug, prereq_slug) not in existing_edges:
            c = concepts_by_slug.get(concept_slug)
            p = concepts_by_slug.get(prereq_slug)
            if c and p:
                ConceptPrerequisite.objects.get_or_create(
                    concept=c,
                    prerequisite=p,
                    defaults={"weight": weight},
                )

    return concepts_by_slug


def normalize_tags_to_concept_slugs(raw_tags: Iterable[str] | None) -> list[str]:
    """Map raw platform tags onto deduplicated canonical concept slugs."""
    slugs: list[str] = []
    if not raw_tags:
        return slugs
    for tag in raw_tags:
        key = str(tag).strip().lower()
        if not key:
            continue
        mapped = TAG_TO_CONCEPT_ALIASES.get(key)
        if mapped and mapped not in slugs:
            slugs.append(mapped)
    return slugs


def sync_problem_concepts(problem: Problem, concepts_by_slug: dict[str, Concept] | None = None) -> list[Concept]:
    """Persist ProblemConcept links derived from problem.raw_tags."""
    concept_map = concepts_by_slug or ensure_concepts_seeded()
    slugs = normalize_tags_to_concept_slugs(problem.raw_tags)
    linked: list[Concept] = []
    for slug in slugs:
        concept = concept_map.get(slug)
        if concept:
            ProblemConcept.objects.get_or_create(problem=problem, concept=concept)
            linked.append(concept)
    return linked
