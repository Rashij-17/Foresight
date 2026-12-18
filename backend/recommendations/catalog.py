"""
Metadata-only starter problem catalog for cold-start recommendations.

Contains only public problem identifiers, canonical URLs, difficulty bands,
and normalized tags (never copyrighted problem statements or scraped prose).
"""

from __future__ import annotations

from knowledge.taxonomy import ensure_concepts_seeded, sync_problem_concepts
from platforms.models import PlatformChoice, Problem

STARTER_PROBLEMS: list[dict] = [
    # Tier 1 — Foundations
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "subarray-sum-equals-k",
        "title": "Subarray Sum Equals K",
        "canonical_url": "https://leetcode.com/problems/subarray-sum-equals-k/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1350,
        "raw_tags": ["arrays", "hashing", "prefix sum"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "product-of-array-except-self",
        "title": "Product of Array Except Self",
        "canonical_url": "https://leetcode.com/problems/product-of-array-except-self/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1250,
        "raw_tags": ["arrays", "prefix sum"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "group-anagrams",
        "title": "Group Anagrams",
        "canonical_url": "https://leetcode.com/problems/group-anagrams/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1200,
        "raw_tags": ["strings", "hashing", "sorting"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "longest-consecutive-sequence",
        "title": "Longest Consecutive Sequence",
        "canonical_url": "https://leetcode.com/problems/longest-consecutive-sequence/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1350,
        "raw_tags": ["arrays", "hashing"],
    },
    {
        "platform": PlatformChoice.CODEFORCES,
        "external_id": "1903A",
        "title": "Halloumi Boxes",
        "canonical_url": "https://codeforces.com/problemset/problem/1903/A",
        "difficulty_label": "800",
        "difficulty_numeric": 800,
        "raw_tags": ["arrays", "greedy", "sortings"],
    },
    {
        "platform": PlatformChoice.CODEFORCES,
        "external_id": "1915C",
        "title": "Can I Square?",
        "canonical_url": "https://codeforces.com/problemset/problem/1915/C",
        "difficulty_label": "800",
        "difficulty_numeric": 800,
        "raw_tags": ["binary search", "math", "implementation"],
    },
    {
        "platform": PlatformChoice.CODEFORCES,
        "external_id": "1850D",
        "title": "Balanced Round",
        "canonical_url": "https://codeforces.com/problemset/problem/1850/D",
        "difficulty_label": "900",
        "difficulty_numeric": 900,
        "raw_tags": ["arrays", "greedy", "sortings"],
    },
    # Tier 2 — Linear & Search Patterns
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "container-with-most-water",
        "title": "Container With Most Water",
        "canonical_url": "https://leetcode.com/problems/container-with-most-water/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1300,
        "raw_tags": ["arrays", "two pointers", "greedy"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "3sum",
        "title": "3Sum",
        "canonical_url": "https://leetcode.com/problems/3sum/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1400,
        "raw_tags": ["arrays", "two pointers", "sorting"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "longest-substring-without-repeating-characters",
        "title": "Longest Substring Without Repeating Characters",
        "canonical_url": "https://leetcode.com/problems/longest-substring-without-repeating-characters/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1300,
        "raw_tags": ["strings", "sliding window", "hashing"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "minimum-window-substring",
        "title": "Minimum Window Substring",
        "canonical_url": "https://leetcode.com/problems/minimum-window-substring/",
        "difficulty_label": "hard",
        "difficulty_numeric": 1750,
        "raw_tags": ["strings", "sliding window", "hashing"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "koko-eating-bananas",
        "title": "Koko Eating Bananas",
        "canonical_url": "https://leetcode.com/problems/koko-eating-bananas/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1400,
        "raw_tags": ["arrays", "binary search", "math"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "find-first-and-last-position-of-element-in-sorted-array",
        "title": "Find First and Last Position of Element in Sorted Array",
        "canonical_url": "https://leetcode.com/problems/find-first-and-last-position-of-element-in-sorted-array/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1300,
        "raw_tags": ["arrays", "binary search"],
    },
    {
        "platform": PlatformChoice.CODEFORCES,
        "external_id": "165B",
        "title": "Burning Midnight Oil",
        "canonical_url": "https://codeforces.com/problemset/problem/165/B",
        "difficulty_label": "1500",
        "difficulty_numeric": 1500,
        "raw_tags": ["binary search", "math"],
    },
    {
        "platform": PlatformChoice.CODEFORCES,
        "external_id": "1487B",
        "title": "Cat Cycle",
        "canonical_url": "https://codeforces.com/problemset/problem/1487/B",
        "difficulty_label": "1200",
        "difficulty_numeric": 1200,
        "raw_tags": ["math", "number theory"],
    },
    # Tier 3 — Core Data Structures
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "reverse-linked-list",
        "title": "Reverse Linked List",
        "canonical_url": "https://leetcode.com/problems/reverse-linked-list/",
        "difficulty_label": "easy",
        "difficulty_numeric": 950,
        "raw_tags": ["linked list", "recursion"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "daily-temperatures",
        "title": "Daily Temperatures",
        "canonical_url": "https://leetcode.com/problems/daily-temperatures/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1400,
        "raw_tags": ["arrays", "monotonic stack", "stack"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "sliding-window-maximum",
        "title": "Sliding Window Maximum",
        "canonical_url": "https://leetcode.com/problems/sliding-window-maximum/",
        "difficulty_label": "hard",
        "difficulty_numeric": 1700,
        "raw_tags": ["arrays", "queue", "sliding window", "heap"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "top-k-frequent-elements",
        "title": "Top K Frequent Elements",
        "canonical_url": "https://leetcode.com/problems/top-k-frequent-elements/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1300,
        "raw_tags": ["arrays", "hashing", "heap"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "validate-binary-search-tree",
        "title": "Validate Binary Search Tree",
        "canonical_url": "https://leetcode.com/problems/validate-binary-search-tree/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1400,
        "raw_tags": ["trees", "recursion", "depth-first search"],
    },
    # Tier 4 — Paradigms & Advanced
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "subsets",
        "title": "Subsets",
        "canonical_url": "https://leetcode.com/problems/subsets/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1250,
        "raw_tags": ["arrays", "recursion", "backtracking", "bit manipulation"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "number-of-islands",
        "title": "Number of Islands",
        "canonical_url": "https://leetcode.com/problems/number-of-islands/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1350,
        "raw_tags": ["graphs", "breadth-first search", "depth-first search"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "coin-change",
        "title": "Coin Change",
        "canonical_url": "https://leetcode.com/problems/coin-change/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1500,
        "raw_tags": ["dynamic programming", "arrays"],
    },
    {
        "platform": PlatformChoice.LEETCODE,
        "external_id": "powx-n",
        "title": "Pow(x, n)",
        "canonical_url": "https://leetcode.com/problems/powx-n/",
        "difficulty_label": "medium",
        "difficulty_numeric": 1350,
        "raw_tags": ["math", "recursion", "bit manipulation"],
    },
]


def ensure_starter_catalog_seeded() -> int:
    """Idempotently seed metadata-only starter problems and sync their concept links."""
    concepts_by_slug = ensure_concepts_seeded()
    created_count = 0
    for item in STARTER_PROBLEMS:
        problem, created = Problem.objects.get_or_create(
            platform=item["platform"],
            external_id=item["external_id"],
            defaults={
                "title": item["title"],
                "canonical_url": item["canonical_url"],
                "difficulty_label": item["difficulty_label"],
                "difficulty_numeric": item["difficulty_numeric"],
                "raw_tags": list(item["raw_tags"]),
            },
        )
        if created:
            created_count += 1
        sync_problem_concepts(problem, concepts_by_slug=concepts_by_slug)
    return created_count
