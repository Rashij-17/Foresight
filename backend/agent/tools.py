"""Typed AgentContext and explicit ToolRegistry wrapping Foresight's deterministic modules."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Callable

from analysis.fingerprinting import rebuild_user_memory
from analysis.services import analyze_submission
from knowledge.estimator import recompute_user_knowledge_map
from recommendations.engine import generate_user_recommendations
from revision.scheduler import sync_user_revision_queue
from submissions.models import Submission

from .models import AgentRun


@dataclass
class AgentContext:
    """Typed context passed cleanly across all 10 steps of Foresight's agent."""

    user: Any
    run: AgentRun
    trigger_type: str
    submission: Submission | None = None
    step_outputs: list[dict[str, Any]] = field(default_factory=list)
    tool_invocations: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    had_partial_failure: bool = False
    analysis_result: dict[str, Any] | None = None
    fingerprints: list[Any] = field(default_factory=list)
    masteries: list[Any] = field(default_factory=list)
    recommendations: list[Any] = field(default_factory=list)
    revision_items: list[Any] = field(default_factory=list)

    def record_step(self, step: str, status: str, ms: int, **details: Any) -> None:
        entry: dict[str, Any] = {"step": step, "status": status, "ms": ms}
        entry.update(details)
        self.step_outputs.append(entry)

    def record_tool(self, tool_name: str, status: str, ms: int, detail: str = "") -> None:
        self.tool_invocations.append(
            {
                "tool": tool_name,
                "status": status,
                "ms": ms,
                "detail": detail,
            }
        )


class ToolRegistry:
    """
    Explicit, mockable registry wrapping Foresight's zero-cost deterministic tools.
    """

    def __init__(
        self,
        *,
        static_analyzer: Callable[[Submission], Any] | None = None,
        fingerprint_matcher: Callable[[Any], list[Any]] | None = None,
        knowledge_updater: Callable[[Any], list[Any]] | None = None,
        recommender: Callable[[Any], list[Any]] | None = None,
        revision_scheduler: Callable[[Any], list[Any]] | None = None,
    ) -> None:
        self._static_analyzer = static_analyzer or analyze_submission
        self._fingerprint_matcher = fingerprint_matcher or rebuild_user_memory
        self._knowledge_updater = knowledge_updater or recompute_user_knowledge_map
        self._recommender = recommender or (lambda u: generate_user_recommendations(u, limit=12))
        self._revision_scheduler = revision_scheduler or sync_user_revision_queue

    def invoke(self, ctx: AgentContext, tool_name: str, fn: Callable[[], Any]) -> tuple[bool, Any]:
        start = time.perf_counter()
        try:
            result = fn()
            ms = int((time.perf_counter() - start) * 1000)
            ctx.record_tool(tool_name, "ok", ms)
            return True, result
        except Exception as exc:  # graceful degradation per AGENT_DESIGN.md
            ms = int((time.perf_counter() - start) * 1000)
            msg = f"{tool_name} failed: {exc}"
            ctx.warnings.append(msg)
            ctx.had_partial_failure = True
            ctx.record_tool(tool_name, "error", ms, detail=str(exc))
            return False, None

    def run_static_analyzer(self, ctx: AgentContext) -> tuple[bool, Any]:
        assert ctx.submission is not None
        return self.invoke(
            ctx,
            "StaticAnalyzerTool",
            lambda: self._static_analyzer(ctx.submission),
        )

    def run_fingerprint_matcher(self, ctx: AgentContext) -> tuple[bool, Any]:
        return self.invoke(
            ctx,
            "FingerprintMatcherTool",
            lambda: self._fingerprint_matcher(ctx.user),
        )

    def run_knowledge_updater(self, ctx: AgentContext) -> tuple[bool, Any]:
        return self.invoke(
            ctx,
            "KnowledgeUpdaterTool",
            lambda: self._knowledge_updater(ctx.user),
        )

    def run_recommender(self, ctx: AgentContext) -> tuple[bool, Any]:
        return self.invoke(
            ctx,
            "RecommenderTool",
            lambda: self._recommender(ctx.user),
        )

    def run_revision_scheduler(self, ctx: AgentContext) -> tuple[bool, Any]:
        return self.invoke(
            ctx,
            "RevisionSchedulerTool",
            lambda: self._revision_scheduler(ctx.user),
        )
