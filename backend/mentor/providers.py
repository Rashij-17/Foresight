"""
Provider-independent Socratic AI Mentor interface (Phase 11 / Module M).

Supports:
1. TemplateFallbackProvider (always available, $0 deterministic core)
2. OllamaMentorProvider (local-first http://127.0.0.1:11434, zero external egress)
"""

from __future__ import annotations

import os
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

import requests

DEFAULT_OLLAMA_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
DEFAULT_OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5-coder:1.5b")

RECOMMENDED_MODELS = [
    {"id": "qwen2.5-coder:1.5b", "size": "~1.0 GB", "note": "Fastest default for CPU-only 16 GB RAM"},
    {"id": "qwen2.5-coder:3b", "size": "~1.9 GB", "note": "Best quality/speed balance on i5-1334U"},
    {"id": "qwen2.5-coder:7b", "size": "~4.7 GB", "note": "Heavy optional (cap num_ctx <= 4096)"},
]


@dataclass
class GroundedMentorContext:
    problem_title: str = ""
    platform: str = ""
    verdict: str = ""
    is_contest_submission: bool = False
    findings: list[dict[str, Any]] = field(default_factory=list)
    recurring_patterns: list[dict[str, Any]] = field(default_factory=list)
    weak_concepts: list[dict[str, Any]] = field(default_factory=list)
    source_snippet: str = ""
    hint_level: int = 1
    user_question: str = ""

    def evidence_summary(self) -> list[str]:
        items: list[str] = []
        if self.problem_title and self.verdict:
            items.append(f"Confirmed verdict: {self.verdict} on {self.problem_title} ({self.platform.upper()})")
        for f in self.findings[:4]:
            line_note = f"Line {f['start_line']}" if f.get("start_line") else "General"
            items.append(f"{f['epistemic_layer']} · {f['category_code']} ({line_note})")
        for fp in self.recurring_patterns[:3]:
            items.append(f"Recurring pattern: {fp['title']} ({fp['occurrence_count']}x)")
        for c in self.weak_concepts[:3]:
            items.append(f"Weak concept: {c['name']} ({round(c['proficiency_score'])}%)")
        return items


@dataclass
class MentorResponse:
    provider: str
    model_name: str
    is_fallback: bool
    guidance_text: str
    hint_level: int
    evidence_used: list[str]


class BaseMentorProvider(ABC):
    """Single contract for all Foresight mentor providers."""

    @abstractmethod
    def is_available(self) -> bool:
        """Return True when this provider can serve requests right now."""

    @abstractmethod
    def generate_guidance(self, context: GroundedMentorContext) -> MentorResponse:
        """Generate progressive, anti-spoiler Socratic guidance grounded in evidence."""


class TemplateFallbackProvider(BaseMentorProvider):
    """Always-available $0 deterministic Socratic mentor formatting real findings."""

    name = "template_fallback"
    model_name = "deterministic-template-v1"

    def is_available(self) -> bool:
        return True

    def generate_guidance(self, context: GroundedMentorContext) -> MentorResponse:
        level = max(1, min(3, int(context.hint_level or 1)))
        evidence = context.evidence_summary()
        parts: list[str] = []

        if context.verdict and context.problem_title:
            parts.append(
                f"Confirmed fact: your attempt on {context.problem_title} ended with {context.verdict}."
            )

        if level == 1:
            parts.append("Level 1 — Conceptual nudge:")
            if context.findings:
                top = context.findings[0]
                line_part = f" near line {top['start_line']}" if top.get("start_line") else ""
                parts.append(
                    f"Look closely at your {top['category_name'].lower()} assumption{line_part}. "
                    f"Ask yourself what invariant must hold before each update or return."
                )
            elif context.recurring_patterns:
                top_fp = context.recurring_patterns[0]
                parts.append(
                    f"Before changing your algorithm, check whether your familiar "
                    f"\"{top_fp['title']}\" pattern ({top_fp['occurrence_count']}x previously) is repeating here."
                )
            elif context.weak_concepts:
                c = context.weak_concepts[0]
                parts.append(
                    f"Pause and verify the core definition of {c['name']} "
                    f"(currently {round(c['proficiency_score'])}% mastery) on a minimal 2-element example."
                )
            else:
                parts.append(
                    "State the time/space bounds and walk through the smallest valid input by hand "
                    "before adjusting your code."
                )
        elif level == 2:
            parts.append("Level 2 — Invariant & edge-case clue:")
            if context.findings:
                for f in context.findings[:2]:
                    line_txt = f"line {f['start_line']}" if f.get("start_line") else "your solution"
                    parts.append(
                        f"- Hypothesis ({f['epistemic_layer']} at {line_txt}): {f['explanation']}"
                    )
            elif context.recurring_patterns:
                top_fp = context.recurring_patterns[0]
                parts.append(
                    f"- Check boundary inputs (empty, n=1, max constraints, duplicates) against "
                    f"\"{top_fp['title']}\"."
                )
            else:
                parts.append(
                    "- Test 4 classic edge cases: empty/minimum input, single element, all equal values, "
                    "and maximum constraint bounds (overflow / O(n^2) risk)."
                )
        else:
            parts.append("Level 3 — Structural fix checklist (no full solution):")
            if context.findings:
                for f in context.findings[:3]:
                    action = f.get("corrective_action") or f"Resolve {f['category_name']} cleanly."
                    line_txt = f" (line {f['start_line']})" if f.get("start_line") else ""
                    parts.append(f"- {f['category_code']}{line_txt}: {action}")
            elif context.recurring_patterns:
                top_fp = context.recurring_patterns[0]
                parts.append(
                    f"- Audit every loop bound, integer width, and base case tied to \"{top_fp['title']}\" "
                    f"and re-verify against a hand-traced counterexample."
                )
            else:
                parts.append(
                    "- Isolate the failing step with a small custom test case, compare expected vs actual "
                    "state after each loop iteration, and verify asymptotic complexity fits constraints."
                )

        if context.user_question.strip():
            parts.append(
                f"Regarding your question (\"{context.user_question.strip()}\"): trace the exact "
                f"variable values at that branch before writing the fix."
            )

        parts.append(
            "Note: Served by Foresight's deterministic template mentor (local Ollama not active)."
        )

        return MentorResponse(
            provider=self.name,
            model_name=self.model_name,
            is_fallback=True,
            guidance_text="\n\n".join(parts),
            hint_level=level,
            evidence_used=evidence,
        )


def _build_socratic_prompt(context: GroundedMentorContext) -> str:
    level_desc = {
        1: "Level 1 (conceptual nudge only — one or two probing questions)",
        2: "Level 2 (invariant & edge-case clue — point to the risky assumption or line)",
        3: "Level 3 (structural fix checklist — concise steps, NEVER full solution code)",
    }.get(context.hint_level, "Level 1 (conceptual nudge)")

    lines = [
        f"Hint level: {level_desc}",
        f"Problem: {context.problem_title or 'General practice'} ({context.platform or 'n/a'})",
        f"Confirmed verdict: {context.verdict or 'n/a'}",
    ]
    if context.findings:
        lines.append("Observed static/inferred findings:")
        for f in context.findings[:5]:
            ln = f"line {f['start_line']}" if f.get("start_line") else "general"
            lines.append(
                f"  - [{f['epistemic_layer']}] {f['category_code']} ({ln}): {f['explanation']}"
            )
    if context.recurring_patterns:
        lines.append("User's recurring historical mistakes:")
        for fp in context.recurring_patterns[:4]:
            lines.append(f"  - {fp['title']} ({fp['occurrence_count']}x)")
    if context.weak_concepts:
        lines.append("User's weak concepts:")
        for c in context.weak_concepts[:4]:
            lines.append(f"  - {c['name']} ({round(c['proficiency_score'])}%)")
    if context.source_snippet:
        lines.append("Relevant code excerpt (read-only evidence):")
        lines.append(context.source_snippet[:1500])
    if context.user_question.strip():
        lines.append(f"Student question: {context.user_question.strip()}")

    return "\n".join(lines)


def is_ollama_enabled() -> bool:
    """Return True only when OLLAMA_ENABLED is explicitly enabled in env."""
    raw = os.getenv("OLLAMA_ENABLED", "False").strip().lower()
    return raw in {"1", "true", "yes", "on"}


class OllamaMentorProvider(BaseMentorProvider):
    """Local-only Ollama provider calling http://127.0.0.1:11434 (zero external egress)."""

    name = "ollama"

    def __init__(
        self,
        base_url: str = DEFAULT_OLLAMA_URL,
        model_name: str = DEFAULT_OLLAMA_MODEL,
        timeout_sec: float = 30.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model_name = model_name
        self.timeout_sec = timeout_sec

    def is_available(self) -> bool:
        if not is_ollama_enabled():
            return False
        try:
            res = requests.get(f"{self.base_url}/api/tags", timeout=1.2)
            return res.status_code == 200
        except requests.RequestException:
            return False

    def generate_guidance(self, context: GroundedMentorContext) -> MentorResponse:
        system_prompt = (
            "You are Foresight, a concise Socratic competitive programming mentor. "
            "Rules: (1) Reference ONLY the provided confirmed facts, findings, and lines. "
            "(2) Distinguish confirmed facts from hypotheses. "
            "(3) Follow the requested hint level strictly. "
            "(4) NEVER output full solution code or complete rewrites."
        )
        payload = {
            "model": self.model_name,
            "stream": False,
            "options": {"num_ctx": 2048, "temperature": 0.3},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": _build_socratic_prompt(context)},
            ],
        }
        res = requests.post(
            f"{self.base_url}/api/chat",
            json=payload,
            timeout=self.timeout_sec,
        )
        res.raise_for_status()
        data = res.json()
        text = (data.get("message") or {}).get("content", "").strip()
        if not text:
            raise ValueError("Ollama returned empty guidance text.")
        return MentorResponse(
            provider=self.name,
            model_name=self.model_name,
            is_fallback=False,
            guidance_text=text,
            hint_level=max(1, min(3, int(context.hint_level or 1))),
            evidence_used=context.evidence_summary(),
        )


def resolve_mentor_provider(*, prefer_template: bool = False) -> BaseMentorProvider:
    if prefer_template or not is_ollama_enabled():
        return TemplateFallbackProvider()
    ollama = OllamaMentorProvider()
    if ollama.is_available():
        return ollama
    return TemplateFallbackProvider()
