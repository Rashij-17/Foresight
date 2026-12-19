"""
Phase 14: Safe, zero-execution static analysis pipelines for Python and Java.

Uses Python's standard library `ast` parser (never exec/eval) for Python submissions,
and bounded line/pattern structural checks for Java submissions.
"""

from __future__ import annotations

import ast
import re

from submissions.models import MAX_SOURCE_CODE_BYTES

from ..models import SubmissionMistake
from .types import ComplexityEstimate, FindingDraft, StaticAnalysisResult


def _validate_size(source_code: str) -> list[str]:
    encoded = source_code.encode("utf-8", errors="replace")
    if len(encoded) > MAX_SOURCE_CODE_BYTES:
        raise ValueError("Source code exceeds the 100 KB static analysis cap.")
    lines = source_code.splitlines()
    if len(lines) > 5000:
        raise ValueError("Source code exceeds the 5,000-line static analysis cap.")
    return lines


def _max_python_loop_depth(tree: ast.AST) -> tuple[int, int]:
    max_depth = 0
    loop_count = 0

    def walk(node: ast.AST, depth: int) -> None:
        nonlocal max_depth, loop_count
        next_depth = depth
        if isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
            loop_count += 1
            next_depth = depth + 1
            if next_depth > max_depth:
                max_depth = next_depth
        for child in ast.iter_child_nodes(node):
            walk(child, next_depth)

    walk(tree, 0)
    return max_depth, loop_count


def run_python_static_pipeline(
    source_code: str,
    *,
    verdict: str = "UNKNOWN",
) -> StaticAnalysisResult:
    """Safely inspect Python code via stdlib `ast` without executing user code."""
    lines = _validate_size(source_code)
    findings: list[FindingDraft] = []
    warnings: list[str] = []

    try:
        tree = ast.parse(source_code)
    except SyntaxError as exc:
        line_no = exc.lineno or 1
        findings.append(
            FindingDraft(
                category_code="IMPLEMENTATION_ERROR",
                epistemic_layer="STATIC_FINDING",
                source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                rule_code="PY_SYNTAX_ERROR",
                confidence=0.95,
                evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                start_line=line_no,
                end_line=line_no,
                explanation=f"Python syntax error near line {line_no}: {exc.msg}.",
                corrective_action="Fix the syntax issue before re-submitting.",
                evidence_payload={"snippet": lines[line_no - 1].strip() if 0 < line_no <= len(lines) else ""},
            )
        )
        return StaticAnalysisResult(
            tools_used=["python_ast", "dsa_rule_engine"],
            tool_warnings=["Python AST parse failed due to SyntaxError."],
            findings=findings,
            complexity=ComplexityEstimate(
                time_complexity="INSUFFICIENT_EVIDENCE",
                space_complexity="INSUFFICIENT_EVIDENCE",
                reason="Syntax error prevented full complexity analysis.",
            ),
            ast_metrics={"max_loop_depth": 0, "loop_count": 0, "has_recursion": False, "has_memoization": False},
        )

    max_depth, loop_count = _max_python_loop_depth(tree)
    has_recursion = False
    has_memo = False

    def _snippet(ln: int | None) -> str:
        if ln and 1 <= ln <= len(lines):
            return lines[ln - 1].strip()
        return ""

    for node in ast.walk(tree):
        # 1. Mutable default arguments
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for default in node.args.defaults + [d for d in node.args.kw_defaults if d is not None]:
                if isinstance(default, (ast.List, ast.Dict, ast.Set)):
                    findings.append(
                        FindingDraft(
                            category_code="IMPLEMENTATION_ERROR",
                            epistemic_layer="STATIC_FINDING",
                            source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                            rule_code="PY_MUTABLE_DEFAULT_ARG",
                            confidence=0.88,
                            evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                            start_line=node.lineno,
                            end_line=node.lineno,
                            explanation=f"Function '{node.name}' uses a mutable default argument (shared across calls).",
                            corrective_action="Default to None and initialize the container inside the function body.",
                            evidence_payload={"snippet": _snippet(node.lineno)},
                        )
                    )
                    break

            # Detect memoization decorators
            for dec in node.decorator_list:
                dec_src = ast.unparse(dec) if hasattr(ast, "unparse") else ""
                if "cache" in dec_src or "lru_cache" in dec_src:
                    has_memo = True

            # Detect direct recursion
            for inner in ast.walk(node):
                if isinstance(inner, ast.Call) and isinstance(inner.func, ast.Name) and inner.func.id == node.name:
                    has_recursion = True
                    break

            if has_recursion and not has_memo and verdict == "TLE":
                findings.append(
                    FindingDraft(
                        category_code="COMPLEXITY",
                        epistemic_layer="INFERRED_ROOT_CAUSE",
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="PY_UNMEMOIZED_RECURSION",
                        confidence=0.78,
                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=node.lineno,
                        end_line=node.lineno,
                        explanation=f"Recursive function '{node.name}' has no @cache/@lru_cache decorator under TLE verdict.",
                        corrective_action="Add functools.cache / memoization or convert to bottom-up DP.",
                        evidence_payload={"snippet": _snippet(node.lineno)},
                    )
                )

        # 2. Bare except clause
        elif isinstance(node, ast.ExceptHandler) and node.type is None:
            findings.append(
                FindingDraft(
                    category_code="EDGE_CASES",
                    epistemic_layer="STATIC_FINDING",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="PY_BARE_EXCEPT",
                    confidence=0.76,
                    evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                    start_line=node.lineno,
                    end_line=node.lineno,
                    explanation="Bare 'except:' can silently swallow IndexError, ValueError, or KeyboardInterrupt.",
                    corrective_action="Catch specific exception types or guard preconditions explicitly.",
                    evidence_payload={"snippet": _snippet(node.lineno)},
                )
            )

        # 3. Off-by-one range(n + 1)
        elif isinstance(node, ast.For) and isinstance(node.iter, ast.Call):
            if isinstance(node.iter.func, ast.Name) and node.iter.func.id == "range" and node.iter.args:
                stop = node.iter.args[-1] if len(node.iter.args) >= 2 else node.iter.args[0]
                if isinstance(stop, ast.BinOp) and isinstance(stop.op, ast.Add):
                    if isinstance(stop.right, ast.Constant) and stop.right.value == 1:
                        findings.append(
                            FindingDraft(
                                category_code="BOUNDARY_CONDITIONS",
                                epistemic_layer="INFERRED_ROOT_CAUSE",
                                source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                                rule_code="PY_RANGE_PLUS_ONE",
                                confidence=0.62,
                                evidence_level=SubmissionMistake.EvidenceLevel.LOW,
                                start_line=node.lineno,
                                end_line=node.lineno,
                                explanation="Loop uses range(... + 1); double-check that index n is valid for 0-based sequences.",
                                corrective_action="Use range(n) when traversing a sequence of length n.",
                                evidence_payload={"snippet": _snippet(node.lineno)},
                            )
                        )

    if max_depth >= 2 and verdict == "TLE":
        findings.append(
            FindingDraft(
                category_code="COMPLEXITY",
                epistemic_layer="INFERRED_ROOT_CAUSE",
                source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                rule_code="PY_NESTED_LOOP_TLE",
                confidence=0.80,
                evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                start_line=1,
                end_line=1,
                explanation=f"Nested loop depth {max_depth} detected under TLE verdict (likely O(n^{max_depth})).",
                corrective_action="Reduce inner search using a dict/set, sorting + two pointers, or prefix sums.",
            )
        )

    time_est = (
        f"O(n^{max_depth})" if max_depth >= 2 else ("O(n)" if loop_count >= 1 else "O(2^n)" if has_recursion and not has_memo else "O(1)")
    )
    space_est = "O(n)" if has_recursion or has_memo else "O(1)"

    return StaticAnalysisResult(
        tools_used=["python_ast", "dsa_rule_engine"],
        tool_warnings=warnings,
        findings=findings,
        complexity=ComplexityEstimate(
            time_complexity=time_est,
            space_complexity=space_est,
            reason=f"Derived conservatively from Python AST (loop depth={max_depth}, recursion={has_recursion}, memo={has_memo}).",
        ),
        ast_metrics={
            "max_loop_depth": max_depth,
            "loop_count": loop_count,
            "has_recursion": has_recursion,
            "has_memoization": has_memo,
        },
    )


def run_java_static_pipeline(
    source_code: str,
    *,
    verdict: str = "UNKNOWN",
) -> StaticAnalysisResult:
    """Safely inspect Java code via bounded static pattern checks without executing user code."""
    lines = _validate_size(source_code)
    findings: list[FindingDraft] = []
    max_depth = 0
    cur_depth = 0
    loop_count = 0
    brace_depth = 0
    loop_brace_stack: list[int] = []

    for idx, raw_line in enumerate(lines, start=1):
        line = raw_line.strip()
        if not line or line.startswith("//"):
            continue

        # 1. Track rough loop nesting depth
        is_loop = bool(re.match(r"^(for|while)\s*\(", line))
        if is_loop:
            loop_count += 1
            cur_depth += 1
            max_depth = max(max_depth, cur_depth)
            loop_brace_stack.append(brace_depth + line.count("{"))

        # 2. Off-by-one <= .length / <= .size()
        if is_loop and re.search(r"<=\s*\w+\.(length|size\(\))", line):
            findings.append(
                FindingDraft(
                    category_code="BOUNDARY_CONDITIONS",
                    epistemic_layer="STATIC_FINDING",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="JAVA_OFF_BY_ONE_BOUND",
                    confidence=0.88,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=idx,
                    end_line=idx,
                    explanation="Loop bound uses '<= length/size()', which accesses one element past the end.",
                    corrective_action="Use strict '<' for 0-based Java arrays and Lists.",
                    evidence_payload={"snippet": line},
                )
            )

        # 3. 32-bit int multiplication assigned to long
        if re.search(r"\blong\s+\w+\s*=\s*[a-zA-Z_]\w*\s*\*\s*[a-zA-Z_]\w*\s*;", line):
            findings.append(
                FindingDraft(
                    category_code="INTEGER_OVERFLOW",
                    epistemic_layer="INFERRED_ROOT_CAUSE",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="JAVA_INT_MUL_OVERFLOW",
                    confidence=0.82,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=idx,
                    end_line=idx,
                    explanation="Multiplying two 32-bit ints before assigning to 'long' can overflow.",
                    corrective_action="Cast an operand first: (long) a * b or 1L * a * b.",
                    evidence_payload={"snippet": line},
                )
            )

        # 4. String == comparison instead of .equals()
        if re.search(r'if\s*\(.*["\'].*==|==\s*["\']', line):
            findings.append(
                FindingDraft(
                    category_code="LOGICAL_ERROR",
                    epistemic_layer="STATIC_FINDING",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="JAVA_STRING_REF_EQUALITY",
                    confidence=0.85,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=idx,
                    end_line=idx,
                    explanation="Comparing Java Strings with '==' checks object identity, not character content.",
                    corrective_action="Use .equals(...) or Objects.equals(a, b) for string comparisons.",
                    evidence_payload={"snippet": line},
                )
            )

        # 5. String concatenation += inside a loop
        if cur_depth >= 1 and re.search(r"\b\w+\s*\+=\s*.*[\"']", line):
            findings.append(
                FindingDraft(
                    category_code="MEMORY_MANAGEMENT",
                    epistemic_layer="OPTIMIZATION_OPPORTUNITY",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="JAVA_STRING_CONCAT_LOOP",
                    confidence=0.78,
                    evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                    start_line=idx,
                    end_line=idx,
                    explanation="Repeated String '+=' inside a loop creates O(n^2) temporary String objects.",
                    corrective_action="Use StringBuilder.append(...) instead.",
                    evidence_payload={"snippet": line},
                )
            )

        # 6. Scanner under TLE
        if verdict == "TLE" and "new Scanner(" in line:
            findings.append(
                FindingDraft(
                    category_code="COMPLEXITY",
                    epistemic_layer="INFERRED_ROOT_CAUSE",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="JAVA_SLOW_SCANNER",
                    confidence=0.72,
                    evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                    start_line=idx,
                    end_line=idx,
                    explanation="java.util.Scanner is slow for large competitive programming inputs.",
                    corrective_action="Switch to BufferedReader + StringTokenizer for fast I/O.",
                    evidence_payload={"snippet": line},
                )
            )

        brace_depth += line.count("{") - line.count("}")
        while loop_brace_stack and brace_depth < loop_brace_stack[-1]:
            loop_brace_stack.pop()
            cur_depth = max(0, cur_depth - 1)

    if max_depth >= 2 and verdict == "TLE":
        findings.append(
            FindingDraft(
                category_code="COMPLEXITY",
                epistemic_layer="INFERRED_ROOT_CAUSE",
                source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                rule_code="JAVA_NESTED_LOOP_TLE",
                confidence=0.80,
                evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                start_line=1,
                end_line=1,
                explanation=f"Nested loop depth {max_depth} detected under TLE verdict.",
                corrective_action="Replace inner linear scan with HashMap/HashSet or two pointers.",
            )
        )

    time_est = f"O(n^{max_depth})" if max_depth >= 2 else ("O(n)" if loop_count >= 1 else "O(1)")
    return StaticAnalysisResult(
        tools_used=["java_static_rules", "dsa_rule_engine"],
        tool_warnings=[],
        findings=findings,
        complexity=ComplexityEstimate(
            time_complexity=time_est,
            space_complexity="INSUFFICIENT_EVIDENCE",
            reason=f"Derived conservatively from Java structural loop scan (max_loop_depth={max_depth}).",
        ),
        ast_metrics={
            "max_loop_depth": max_depth,
            "loop_count": loop_count,
            "has_recursion": False,
            "has_memoization": False,
        },
    )
