"""Typed data structures for C++ static analysis outputs."""

from dataclasses import dataclass, field
from typing import Optional


@dataclass(frozen=True)
class FindingDraft:
    category_code: str
    epistemic_layer: str
    source_tool: str
    rule_code: str
    confidence: float
    evidence_level: str
    explanation: str
    corrective_action: str = ""
    start_line: Optional[int] = None
    end_line: Optional[int] = None
    evidence_payload: dict = field(default_factory=dict)


@dataclass(frozen=True)
class ComplexityEstimate:
    time_complexity: str
    space_complexity: str
    reason: str


@dataclass
class StaticAnalysisResult:
    tools_used: list[str] = field(default_factory=list)
    tool_warnings: list[str] = field(default_factory=list)
    findings: list[FindingDraft] = field(default_factory=list)
    complexity: ComplexityEstimate = field(
        default_factory=lambda: ComplexityEstimate(
            time_complexity="INSUFFICIENT_EVIDENCE",
            space_complexity="INSUFFICIENT_EVIDENCE",
            reason="No source code provided for static complexity estimation.",
        )
    )
    ast_metrics: dict = field(default_factory=dict)
