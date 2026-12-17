"""Non-bypassing URL metadata parser extracting problem identifiers from URLs."""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class ParsedProblemUrl:
    platform: str
    external_id: str
    title_hint: str
    canonical_url: str


_CF_CONTEST_RE = re.compile(
    r"codeforces\.com/(?:contest|gym)/(\d+)/problem/([A-Za-z0-9]+)", re.IGNORECASE
)
_CF_PROBLEMSET_RE = re.compile(
    r"codeforces\.com/problemset/problem/(\d+)/([A-Za-z0-9]+)", re.IGNORECASE
)
_LC_RE = re.compile(r"leetcode\.com/problems/([a-z0-9-]+)", re.IGNORECASE)
_CC_RE = re.compile(r"codechef\.com/(?:[A-Z0-9]+/)?problems/([A-Z0-9_]+)", re.IGNORECASE)
_AC_RE = re.compile(r"atcoder\.jp/contests/([a-z0-9_-]+)/tasks/([a-z0-9_]+)", re.IGNORECASE)
_GFG_RE = re.compile(r"geeksforgeeks\.org/problems/([a-z0-9-]+)", re.IGNORECASE)
_HR_RE = re.compile(r"hackerrank\.com/challenges/([a-z0-9-]+)", re.IGNORECASE)


def _slug_to_title(slug: str) -> str:
    return " ".join(part.capitalize() for part in slug.split("-") if part)


def parse_problem_url(url: str) -> ParsedProblemUrl:
    """Parse canonical platform, problem ID, and title hint from a pasted URL without scraping."""
    clean = (url or "").strip()

    for pattern in (_CF_CONTEST_RE, _CF_PROBLEMSET_RE):
        match = pattern.search(clean)
        if match:
            contest_id, idx = match.group(1), match.group(2).upper()
            ext_id = f"{contest_id}{idx}"
            return ParsedProblemUrl(
                platform="codeforces",
                external_id=ext_id,
                title_hint=f"Codeforces {ext_id}",
                canonical_url=f"https://codeforces.com/problemset/problem/{contest_id}/{idx}",
            )

    if match := _LC_RE.search(clean):
        slug = match.group(1).lower()
        return ParsedProblemUrl(
            platform="leetcode",
            external_id=slug,
            title_hint=_slug_to_title(slug),
            canonical_url=f"https://leetcode.com/problems/{slug}/",
        )

    if match := _AC_RE.search(clean):
        contest, task = match.group(1).lower(), match.group(2).lower()
        return ParsedProblemUrl(
            platform="atcoder",
            external_id=task,
            title_hint=task.upper(),
            canonical_url=f"https://atcoder.jp/contests/{contest}/tasks/{task}",
        )

    if match := _CC_RE.search(clean):
        code = match.group(1).upper()
        return ParsedProblemUrl(
            platform="codechef",
            external_id=code,
            title_hint=code,
            canonical_url=f"https://www.codechef.com/problems/{code}",
        )

    if match := _GFG_RE.search(clean):
        slug = match.group(1).lower()
        return ParsedProblemUrl(
            platform="geeksforgeeks",
            external_id=slug,
            title_hint=_slug_to_title(slug),
            canonical_url=f"https://www.geeksforgeeks.org/problems/{slug}/1",
        )

    if match := _HR_RE.search(clean):
        slug = match.group(1).lower()
        return ParsedProblemUrl(
            platform="hackerrank",
            external_id=slug,
            title_hint=_slug_to_title(slug),
            canonical_url=f"https://www.hackerrank.com/challenges/{slug}/problem",
        )

    return ParsedProblemUrl(
        platform="other",
        external_id="",
        title_hint="",
        canonical_url=clean,
    )
