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
    # Arrays & Prefix Techniques
    "array": "arrays",
    "arrays": "arrays",
    "implementation": "arrays",
    "simulation": "arrays",
    "prefix sum": "arrays",
    "prefix-sum": "arrays",
    "prefix sums": "arrays",
    "difference array": "arrays",
    "matrix": "arrays",
    "matrices": "arrays",
    "counting": "arrays",
    "enumeration": "arrays",
    "brute force": "arrays",
    "data structures": "arrays",
    "constructive algorithms": "arrays",
    # Strings
    "string": "strings",
    "strings": "strings",
    "string matching": "strings",
    "rolling hash": "strings",
    "hash function": "strings",
    "hashing strings": "strings",
    "strings suffix structures": "strings",
    "suffix array": "strings",
    "kmp": "strings",
    "palindrome": "strings",
    "parsing": "strings",
    "expression parsing": "strings",
    # Hashing
    "hash table": "hashing",
    "hash tables": "hashing",
    "hashing": "hashing",
    "hash-table": "hashing",
    "hash map": "hashing",
    "hashmap": "hashing",
    "hash set": "hashing",
    "hashset": "hashing",
    "ordered set": "hashing",
    # Math & Number Theory
    "math": "math-number-theory",
    "maths": "math-number-theory",
    "mathematics": "math-number-theory",
    "number theory": "math-number-theory",
    "number-theory": "math-number-theory",
    "combinatorics": "math-number-theory",
    "probabilities": "math-number-theory",
    "probability and statistics": "math-number-theory",
    "geometry": "math-number-theory",
    "game theory": "math-number-theory",
    "games": "math-number-theory",
    "modular arithmetic": "math-number-theory",
    "brainteaser": "math-number-theory",
    "chinese remainder theorem": "math-number-theory",
    "fft": "math-number-theory",
    "matrices math": "math-number-theory",
    "counting sort": "math-number-theory",
    "reservoir sampling": "math-number-theory",
    "rejection sampling": "math-number-theory",
    "randomized": "math-number-theory",
    # Two Pointers
    "two pointers": "two-pointers",
    "two-pointers": "two-pointers",
    "two pointer": "two-pointers",
    "fast and slow pointers": "two-pointers",
    # Sliding Window
    "sliding window": "sliding-window",
    "sliding-window": "sliding-window",
    "sliding windows": "sliding-window",
    # Binary Search
    "binary search": "binary-search",
    "binary-search": "binary-search",
    "ternary search": "binary-search",
    "meet-in-the-middle": "binary-search",
    "binary search on answer": "binary-search",
    # Sorting & Greedy
    "greedy": "sorting-greedy",
    "sortings": "sorting-greedy",
    "sorting": "sorting-greedy",
    "sorting-greedy": "sorting-greedy",
    "sort": "sorting-greedy",
    "bucket sort": "sorting-greedy",
    "radix sort": "sorting-greedy",
    "merge sort": "sorting-greedy",
    "quickselect": "sorting-greedy",
    "line sweep": "sorting-greedy",
    "sweep line": "sorting-greedy",
    "intervals": "sorting-greedy",
    # Linked Lists
    "linked list": "linked-lists",
    "linked lists": "linked-lists",
    "linked-lists": "linked-lists",
    "linked-list": "linked-lists",
    "doubly-linked list": "linked-lists",
    "doubly linked list": "linked-lists",
    # Stacks
    "stack": "stacks",
    "stacks": "stacks",
    "monotonic stack": "stacks",
    "monotonic-stack": "stacks",
    # Queues
    "queue": "queues",
    "queues": "queues",
    "deque": "queues",
    "monotonic queue": "queues",
    "monotonic-queue": "queues",
    # Heaps
    "heap": "heaps",
    "heaps": "heaps",
    "heap (priority queue)": "heaps",
    "priority queue": "heaps",
    "priority-queue": "heaps",
    # Trees & Hierarchical Structures
    "tree": "trees",
    "trees": "trees",
    "binary tree": "trees",
    "binary trees": "trees",
    "binary-tree": "trees",
    "binary search tree": "trees",
    "binary-search-tree": "trees",
    "bst": "trees",
    "n-ary tree": "trees",
    "trie": "trees",
    "tries": "trees",
    "segment tree": "trees",
    "segment trees": "trees",
    "segment-tree": "trees",
    "binary indexed tree": "trees",
    "binary-indexed-tree": "trees",
    "fenwick tree": "trees",
    "fenwick": "trees",
    "lca": "trees",
    "lowest common ancestor": "trees",
    # Recursion & Divide and Conquer
    "recursion": "recursion",
    "divide and conquer": "recursion",
    "divide-and-conquer": "recursion",
    # Backtracking
    "backtracking": "backtracking",
    # Graphs, Traversals, Union Find, Shortest Path
    "graph": "graphs",
    "graphs": "graphs",
    "graph theory": "graphs",
    "dfs": "graphs",
    "dfs and similar": "graphs",
    "depth-first search": "graphs",
    "depth first search": "graphs",
    "depth-first-search": "graphs",
    "bfs": "graphs",
    "breadth-first search": "graphs",
    "breadth first search": "graphs",
    "breadth-first-search": "graphs",
    "shortest path": "graphs",
    "shortest paths": "graphs",
    "shortest-path": "graphs",
    "dijkstra": "graphs",
    "bellman-ford": "graphs",
    "floyd-warshall": "graphs",
    "dsu": "graphs",
    "union find": "graphs",
    "union-find": "graphs",
    "disjoint set": "graphs",
    "disjoint set union": "graphs",
    "topological sort": "graphs",
    "topological-sort": "graphs",
    "minimum spanning tree": "graphs",
    "strongly connected component": "graphs",
    "biconnected component": "graphs",
    "eulerian circuit": "graphs",
    "graph matchings": "graphs",
    "flows": "graphs",
    "2-sat": "graphs",
    # Dynamic Programming
    "dp": "dynamic-programming",
    "dynamic programming": "dynamic-programming",
    "dynamic-programming": "dynamic-programming",
    "memoization": "dynamic-programming",
    "bitmask dp": "dynamic-programming",
    "knapsack": "dynamic-programming",
    # Bit Manipulation
    "bitmasks": "bit-manipulation",
    "bitmask": "bit-manipulation",
    "bit manipulation": "bit-manipulation",
    "bit-manipulation": "bit-manipulation",
    "bitwise": "bit-manipulation",
}

# Distinct canonical sub-topic display labels (does NOT collapse distinct concepts like
# DFS vs BFS, Binary Trees vs BST, Segment Trees vs Tries, or Union Find vs Shortest Path).
TOPIC_CANONICAL_LABELS: dict[str, str] = {
    "dp": "Dynamic Programming",
    "dynamic programming": "Dynamic Programming",
    "dynamic-programming": "Dynamic Programming",
    "memoization": "Memoization",
    "binary search": "Binary Search",
    "binary-search": "Binary Search",
    "ternary search": "Ternary Search",
    "graph": "Graphs",
    "graphs": "Graphs",
    "graph theory": "Graphs",
    "dfs": "DFS",
    "dfs and similar": "DFS",
    "depth-first search": "DFS",
    "depth first search": "DFS",
    "depth-first-search": "DFS",
    "bfs": "BFS",
    "breadth-first search": "BFS",
    "breadth first search": "BFS",
    "breadth-first-search": "BFS",
    "two pointers": "Two Pointers",
    "two-pointers": "Two Pointers",
    "two pointer": "Two Pointers",
    "hash table": "Hashing",
    "hash tables": "Hashing",
    "hashing": "Hashing",
    "hash-table": "Hashing",
    "hash map": "Hashing",
    "hashmap": "Hashing",
    "math": "Mathematics",
    "maths": "Mathematics",
    "mathematics": "Mathematics",
    "number theory": "Number Theory",
    "number-theory": "Number Theory",
    "combinatorics": "Combinatorics",
    "array": "Arrays",
    "arrays": "Arrays",
    "prefix sum": "Prefix Sum",
    "prefix-sum": "Prefix Sum",
    "prefix sums": "Prefix Sum",
    "matrix": "Matrices",
    "matrices": "Matrices",
    "string": "Strings",
    "strings": "Strings",
    "string matching": "String Matching",
    "sliding window": "Sliding Window",
    "sliding-window": "Sliding Window",
    "sliding windows": "Sliding Window",
    "tree": "Trees",
    "trees": "Trees",
    "binary tree": "Binary Trees",
    "binary trees": "Binary Trees",
    "binary-tree": "Binary Trees",
    "binary search tree": "BST",
    "binary-search-tree": "BST",
    "bst": "BST",
    "trie": "Tries",
    "tries": "Tries",
    "segment tree": "Segment Trees",
    "segment trees": "Segment Trees",
    "segment-tree": "Segment Trees",
    "binary indexed tree": "Fenwick / BIT",
    "binary-indexed-tree": "Fenwick / BIT",
    "fenwick tree": "Fenwick / BIT",
    "fenwick": "Fenwick / BIT",
    "recursion": "Recursion",
    "divide and conquer": "Divide and Conquer",
    "divide-and-conquer": "Divide and Conquer",
    "backtracking": "Backtracking",
    "greedy": "Greedy",
    "heap": "Heaps",
    "heaps": "Heaps",
    "heap (priority queue)": "Heaps",
    "priority queue": "Heaps",
    "priority-queue": "Heaps",
    "stack": "Stacks",
    "stacks": "Stacks",
    "monotonic stack": "Monotonic Stack",
    "monotonic-stack": "Monotonic Stack",
    "queue": "Queues",
    "queues": "Queues",
    "deque": "Deques",
    "monotonic queue": "Monotonic Queue",
    "monotonic-queue": "Monotonic Queue",
    "linked list": "Linked Lists",
    "linked lists": "Linked Lists",
    "linked-lists": "Linked Lists",
    "linked-list": "Linked Lists",
    "doubly-linked list": "Linked Lists",
    "sorting": "Sorting",
    "sortings": "Sorting",
    "sort": "Sorting",
    "bit manipulation": "Bit Manipulation",
    "bit-manipulation": "Bit Manipulation",
    "bitmasks": "Bitmasks",
    "bitmask": "Bitmasks",
    "dsu": "Union Find",
    "union find": "Union Find",
    "union-find": "Union Find",
    "disjoint set": "Union Find",
    "disjoint set union": "Union Find",
    "topological sort": "Topological Sort",
    "topological-sort": "Topological Sort",
    "shortest path": "Shortest Path",
    "shortest paths": "Shortest Path",
    "shortest-path": "Shortest Path",
    "dijkstra": "Shortest Path",
    "minimum spanning tree": "Minimum Spanning Tree",
    "implementation": "Implementation",
    "simulation": "Simulation",
    "counting": "Counting",
    "geometry": "Geometry",
    "game theory": "Game Theory",
    "games": "Game Theory",
    "ordered set": "Ordered Set",
}


def normalize_topic_label(raw_tag: str | None) -> str | None:
    """
    Map a raw platform tag to a clean canonical display topic label without
    incorrectly merging distinct concepts (e.g., DFS stays distinct from BFS,
    Binary Trees stay distinct from BST, Segment Trees stay distinct from Tries).
    """
    if not raw_tag:
        return None
    key = str(raw_tag).strip().lower()
    if not key:
        return None
    if key in TOPIC_CANONICAL_LABELS:
        return TOPIC_CANONICAL_LABELS[key]
    return " ".join(part.capitalize() for part in key.replace("-", " ").split())


def normalize_tags_to_topic_labels(raw_tags: Iterable[str] | None) -> list[str]:
    """Return deduplicated canonical topic display labels preserving original order."""
    labels: list[str] = []
    if not raw_tags:
        return labels
    seen: set[str] = set()
    for tag in raw_tags:
        label = normalize_topic_label(tag)
        if label and label.lower() not in seen:
            seen.add(label.lower())
            labels.append(label)
    return labels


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


def bulk_sync_problem_concepts(
    problems: Iterable[Problem],
    concepts_by_slug: dict[str, Concept] | None = None,
) -> int:
    """Efficiently bulk-link ProblemConcept rows for 1,000+ imported problems."""
    concept_map = concepts_by_slug or ensure_concepts_seeded()
    prob_list = [p for p in problems if p.id]
    if not prob_list:
        return 0
    existing = set(
        ProblemConcept.objects.filter(problem_id__in=[p.id for p in prob_list]).values_list(
            "problem_id", "concept_id"
        )
    )
    to_create: list[ProblemConcept] = []
    for prob in prob_list:
        for slug in normalize_tags_to_concept_slugs(prob.raw_tags):
            concept = concept_map.get(slug)
            if concept and (prob.id, concept.id) not in existing:
                existing.add((prob.id, concept.id))
                to_create.append(ProblemConcept(problem_id=prob.id, concept_id=concept.id))
    if to_create:
        ProblemConcept.objects.bulk_create(to_create, ignore_conflicts=True, batch_size=500)
    return len(to_create)
