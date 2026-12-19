"""
Safe, zero-execution static analysis pipelines for Python and Java (Phase 4 hardened).

- Python: uses stdlib `ast` (never exec/eval) with per-function scoping so recursion/memo
  flags never leak between sibling functions, plus AST detection for nested list aliasing
  and context-aware range(len(...) + 1) off-by-one checks.
- Java: strips block/line comments safely while preserving 1:1 line numbering, tracks
  per-method int vs long variable types, strips string/char literals before brace counting,
  and flags String reference equality strictly when comparing against a double-quoted literal.
"""

from __future__ import annotations

import ast
import re

from submissions.models import MAX_SOURCE_CODE_BYTES

from ..models import SubmissionMistake
from .parser import UntrustedCodeValidationError
from .types import ComplexityEstimate, FindingDraft, StaticAnalysisResult


def _validate_size(source_code: str) -> list[str]:
    encoded = source_code.encode("utf-8", errors="replace")
    if len(encoded) > MAX_SOURCE_CODE_BYTES:
        raise UntrustedCodeValidationError("Source code exceeds the 100 KB static analysis cap.")
    lines = source_code.splitlines()
    if len(lines) > 5000:
        raise UntrustedCodeValidationError("Source code exceeds the 5,000-line static analysis cap.")
    return lines


def _is_constant_python_range(node: ast.For) -> bool:
    if isinstance(node.iter, ast.Call) and isinstance(node.iter.func, ast.Name) and node.iter.func.id == "range":
        if len(node.iter.args) == 1 and isinstance(node.iter.args[0], ast.Constant) and isinstance(node.iter.args[0].value, int):
            return node.iter.args[0].value <= 64
        if len(node.iter.args) == 2 and all(isinstance(a, ast.Constant) and isinstance(a.value, int) for a in node.iter.args):
            return abs(node.iter.args[1].value - node.iter.args[0].value) <= 64
    return False


def _max_non_constant_python_loop_depth(tree: ast.AST) -> tuple[int, int]:
    max_depth = 0
    loop_count = 0

    def walk(node: ast.AST, depth: int) -> None:
        nonlocal max_depth, loop_count
        next_depth = depth
        if isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
            loop_count += 1
            if not (isinstance(node, ast.For) and depth >= 1 and _is_constant_python_range(node)):
                next_depth = depth + 1
                if next_depth > max_depth:
                    max_depth = next_depth
        for child in ast.iter_child_nodes(node):
            walk(child, next_depth)

    walk(tree, 0)
    return max_depth, loop_count


def _is_nested_list_mult(node: ast.AST) -> bool:
    """Detect `[[0] * m] * n` or `[[...] for ...] * n` patterns that alias inner lists."""
    if not isinstance(node, ast.BinOp) or not isinstance(node.op, ast.Mult):
        return False
    # Check both `inner * n` and `n * inner`
    for list_side in (node.left, node.right):
        if isinstance(list_side, ast.List) and len(list_side.elts) == 1:
            elem = list_side.elts[0]
            if isinstance(elem, (ast.List, ast.Dict, ast.Set)):
                return True
            if isinstance(elem, ast.BinOp) and isinstance(elem.op, ast.Mult):
                if isinstance(elem.left, ast.List) or isinstance(elem.right, ast.List):
                    return True
    return False


def _is_range_len_plus_one(node: ast.For) -> bool:
    """Flag range(len(seq) + 1) or range(0, len(seq) + 1), never valid 1-based range(1, n + 1)."""
    if not isinstance(node.iter, ast.Call):
        return False
    if not (isinstance(node.iter.func, ast.Name) and node.iter.func.id == "range"):
        return False
    args = node.iter.args
    if not args:
        return False

    # range(stop) or range(0, stop)
    if len(args) == 1:
        stop = args[0]
    elif len(args) >= 2:
        start, stop = args[0], args[1]
        # Skip 1-based inclusive loops like `range(1, n + 1)`
        if isinstance(start, ast.Constant) and start.value == 1:
            return False
        if not (isinstance(start, ast.Constant) and start.value == 0):
            return False
    else:
        return False

    if isinstance(stop, ast.BinOp) and isinstance(stop.op, ast.Add):
        if isinstance(stop.right, ast.Constant) and stop.right.value == 1:
            # High confidence specifically when stop is `len(...) + 1`
            if (
                isinstance(stop.left, ast.Call)
                and isinstance(stop.left.func, ast.Name)
                and stop.left.func.id == "len"
            ):
                return True
    return False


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

    max_depth, loop_count = _max_non_constant_python_loop_depth(tree)
    any_recursion = False
    any_memo = False

    def _snippet(ln: int | None) -> str:
        if ln and 1 <= ln <= len(lines):
            return lines[ln - 1].strip()
        return ""

    for node in ast.walk(tree):
        # 1. Per-function checks (reset recursion/memo state strictly per function!)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for default in node.args.defaults + [d for d in node.args.kw_defaults if d is not None]:
                if isinstance(default, (ast.List, ast.Dict, ast.Set)):
                    findings.append(
                        FindingDraft(
                            category_code="IMPLEMENTATION_ERROR",
                            epistemic_layer="STATIC_FINDING",
                            source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                            rule_code="PY_MUTABLE_DEFAULT_ARG",
                            confidence=0.90,
                            evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                            start_line=node.lineno,
                            end_line=node.lineno,
                            explanation=f"Function '{node.name}' uses a mutable default argument (shared across calls).",
                            corrective_action="Default to None and initialize the container inside the function body.",
                            evidence_payload={"snippet": _snippet(node.lineno), "concept": "Functions & state", "subcategory": "mutable_default", "detection_method": "python_ast"},
                        )
                    )
                    break

            fn_has_memo = False
            for dec in node.decorator_list:
                dec_src = ast.unparse(dec) if hasattr(ast, "unparse") else ""
                if "cache" in dec_src or "lru_cache" in dec_src:
                    fn_has_memo = True

            fn_self_calls = 0
            for inner in ast.walk(node):
                if isinstance(inner, ast.Call) and isinstance(inner.func, ast.Name) and inner.func.id == node.name:
                    fn_self_calls += 1

            fn_has_recursion = fn_self_calls > 0
            any_recursion = any_recursion or fn_has_recursion
            any_memo = any_memo or fn_has_memo

            if fn_self_calls >= 2 and not fn_has_memo and verdict == "TLE":
                findings.append(
                    FindingDraft(
                        category_code="COMPLEXITY",
                        epistemic_layer="INFERRED_ROOT_CAUSE",
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="PY_UNMEMOIZED_RECURSION",
                        confidence=0.82,
                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=node.lineno,
                        end_line=node.lineno,
                        explanation=f"Recursive function '{node.name}' makes {fn_self_calls} self-calls with no @cache/@lru_cache decorator under TLE verdict.",
                        corrective_action="Add functools.cache / memoization or convert to bottom-up DP.",
                        evidence_payload={"snippet": _snippet(node.lineno), "branch_calls": fn_self_calls, "concept": "Dynamic programming", "subcategory": "unmemoized_recursion", "detection_method": "python_ast"},
                    )
                )

        # 2. Nested list aliasing (`[[0] * m] * n`)
        elif isinstance(node, ast.BinOp) and _is_nested_list_mult(node):
            findings.append(
                FindingDraft(
                    category_code="IMPLEMENTATION_ERROR",
                    epistemic_layer="STATIC_FINDING",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="PY_NESTED_LIST_ALIASING",
                    confidence=0.92,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=node.lineno,
                    end_line=node.lineno,
                    explanation="Multiplying a list containing a mutable list/dict/set repeats references to the SAME inner object (mutating one row mutates all rows).",
                    corrective_action="Use a list comprehension instead: [[0] * m for _ in range(n)].",
                    evidence_payload={"snippet": _snippet(node.lineno), "concept": "2D arrays & aliasing", "subcategory": "nested_list_aliasing", "detection_method": "python_ast"},
                )
            )

        # 3. Bare except clause
        elif isinstance(node, ast.ExceptHandler) and node.type is None:
            findings.append(
                FindingDraft(
                    category_code="EDGE_CASES",
                    epistemic_layer="STATIC_FINDING",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="PY_BARE_EXCEPT",
                    confidence=0.80,
                    evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                    start_line=node.lineno,
                    end_line=node.lineno,
                    explanation="Bare 'except:' can silently swallow IndexError, ValueError, or KeyboardInterrupt.",
                    corrective_action="Catch specific exception types or guard preconditions explicitly.",
                    evidence_payload={"snippet": _snippet(node.lineno), "concept": "Error handling", "subcategory": "bare_except", "detection_method": "python_ast"},
                )
            )

        # 4. Context-aware off-by-one `range(len(seq) + 1)` (never flags valid `range(1, n + 1)`)
        elif isinstance(node, ast.For) and _is_range_len_plus_one(node):
            findings.append(
                FindingDraft(
                    category_code="BOUNDARY_CONDITIONS",
                    epistemic_layer="STATIC_FINDING",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="PY_RANGE_PLUS_ONE",
                    confidence=0.88,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=node.lineno,
                    end_line=node.lineno,
                    explanation="Loop uses range(len(...) + 1), which accesses one past the valid 0-based sequence index.",
                    corrective_action="Use range(len(seq)) when traversing a 0-based sequence.",
                    evidence_payload={"snippet": _snippet(node.lineno), "concept": "Array indexing", "subcategory": "range_plus_one", "detection_method": "python_ast"},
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
                explanation=f"Non-constant nested loop depth {max_depth} detected under TLE verdict (likely O(n^{max_depth})).",
                corrective_action="Reduce inner search using a dict/set, sorting + two pointers, or prefix sums.",
                evidence_payload={"concept": "Time complexity", "subcategory": "nested_loop", "detection_method": "python_ast", "snippet": _snippet(1)},
            )
        )

    time_est = (
        f"O(n^{max_depth})"
        if max_depth >= 2
        else ("O(n)" if loop_count >= 1 else "O(2^n)" if any_recursion and not any_memo else "O(1)")
    )
    space_est = "O(n)" if any_recursion or any_memo else "O(1)"

    return StaticAnalysisResult(
        tools_used=["python_ast", "dsa_rule_engine"],
        tool_warnings=warnings,
        findings=findings,
        complexity=ComplexityEstimate(
            time_complexity=time_est,
            space_complexity=space_est,
            reason=f"Derived conservatively from Python AST (non-constant loop depth={max_depth}, recursion={any_recursion}, memo={any_memo}).",
        ),
        ast_metrics={
            "max_loop_depth": max_depth,
            "loop_count": loop_count,
            "has_recursion": any_recursion,
            "has_memoization": any_memo,
        },
    )


def _strip_java_comments_preserve_lines(source_code: str) -> str:
    """Strip /* ... */ and // ... comments while keeping string literals intact and line counts 1:1."""
    out: list[str] = []
    i = 0
    n = len(source_code)
    in_str: str | None = None
    while i < n:
        ch = source_code[i]
        nxt = source_code[i + 1] if i + 1 < n else ""
        if in_str:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(nxt)
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_str = ch
            out.append(ch)
            i += 1
            continue
        if ch == "/" and nxt == "/":
            while i < n and source_code[i] != "\n":
                i += 1
            continue
        if ch == "/" and nxt == "*":
            i += 2
            while i < n - 1 and not (source_code[i] == "*" and source_code[i + 1] == "/"):
                if source_code[i] == "\n":
                    out.append("\n")
                i += 1
            i += 2
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _strip_java_literals(line: str) -> str:
    """Replace string and char literal contents with empty quotes for safe brace/operator scans."""
    cleaned = re.sub(r'"(?:\\.|[^"\\])*"', '""', line)
    cleaned = re.sub(r"'(?:\\.|[^'\\])*'", "''", cleaned)
    return cleaned


_STRING_EQ_LITERAL_RE = re.compile(
    r'(?:"(?:\\.|[^"\\])*"\s*(?:==|!=)\s*[A-Za-z_]\w*(?:\s*\[[^\]]+\])?|\b[A-Za-z_]\w*(?:\s*\[[^\]]+\])?\s*(?:==|!=)\s*"(?:\\.|[^"\\])*")'
)
_JAVA_OFF_BY_ONE_RE = re.compile(r"<=\s*[\w\[\].]+\.(?:length|size\(\))(?!\s*-\s*[1-9]\d*)")
_JAVA_STRING_CONCAT_RE = re.compile(r"\b([A-Za-z_]\w*)\s*\+=\s*(.+?)\s*;")


def run_java_static_pipeline(
    source_code: str,
    *,
    verdict: str = "UNKNOWN",
) -> StaticAnalysisResult:
    """Safely inspect Java code via comment-stripped, type-aware structural rules."""
    raw_lines = _validate_size(source_code)
    clean_source = _strip_java_comments_preserve_lines(source_code)
    lines = clean_source.splitlines()

    findings: list[FindingDraft] = []
    max_depth = 0
    cur_depth = 0
    loop_count = 0
    brace_depth = 0
    loop_brace_stack: list[int] = []
    # Track declared int/long/String variable types across methods conservatively
    int_vars: set[str] = set()
    long_vars: set[str] = set()
    string_vars: set[str] = set()
    method_brace_level: int | None = None

    for idx, clean_line in enumerate(lines, start=1):
        line = clean_line.strip()
        if not line:
            continue
        raw_snippet = raw_lines[idx - 1].strip() if idx - 1 < len(raw_lines) else line
        no_lit = _strip_java_literals(line)

        # Reset type maps at method boundary
        if re.search(r"\b(?:int|long|void|boolean|String|double|float)\s+\w+\s*\([^)]*\)\s*\{", no_lit):
            int_vars = set()
            long_vars = set()
            string_vars = set()
            method_brace_level = brace_depth + no_lit.count("{")
            m_params = re.search(r"\(([^)]*)\)", no_lit)
            if m_params:
                for p in m_params.group(1).split(","):
                    pm = re.match(r"\s*(?:final\s+)?(int|long|String)\s+([A-Za-z_]\w*)\b", p)
                    if pm:
                        if pm.group(1) == "int":
                            int_vars.add(pm.group(2))
                        elif pm.group(1) == "long":
                            long_vars.add(pm.group(2))
                        else:
                            string_vars.add(pm.group(2))

        # Collect local int/long/String declarations
        for lm in re.finditer(r"\b(int|long|String)\s+([A-Za-z_]\w*)\s*(?:=|;|,)", no_lit):
            if lm.group(1) == "int":
                int_vars.add(lm.group(2))
                long_vars.discard(lm.group(2))
                string_vars.discard(lm.group(2))
            elif lm.group(1) == "long":
                long_vars.add(lm.group(2))
                int_vars.discard(lm.group(2))
                string_vars.discard(lm.group(2))
            else:
                string_vars.add(lm.group(2))
                int_vars.discard(lm.group(2))
                long_vars.discard(lm.group(2))

        # 1. Track loop nesting depth (supports both multi-line and single-line Java methods)
        is_loop = bool(re.search(r"\b(for|while)\s*\(", no_lit))
        if is_loop:
            loop_count += 1
            cur_depth += 1
            max_depth = max(max_depth, cur_depth)
            loop_brace_stack.append(brace_depth + no_lit.count("{"))

        # 2. Off-by-one <= .length / <= .size() (explicitly ignores valid `<= a.length - 1`!)
        if is_loop and _JAVA_OFF_BY_ONE_RE.search(no_lit):
            findings.append(
                FindingDraft(
                    category_code="BOUNDARY_CONDITIONS",
                    epistemic_layer="STATIC_FINDING",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="JAVA_OFF_BY_ONE_BOUND",
                    confidence=0.90,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=idx,
                    end_line=idx,
                    explanation="Loop bound uses '<= length/size()', which accesses one element past the end.",
                    corrective_action="Use strict '<' for 0-based Java arrays and Lists.",
                    evidence_payload={"snippet": raw_snippet, "concept": "Array indexing", "subcategory": "off_by_one", "detection_method": "java_static_rules"},
                )
            )

        # 3. 32-bit int * int assigned to long (skips long * long and explicit (long) casts!)
        if m_mul := re.search(r"\blong\s+\w+\s*=\s*([A-Za-z_]\w*)\s*\*\s*([A-Za-z_]\w*)\s*;", no_lit):
            op1, op2 = m_mul.group(1), m_mul.group(2)
            both_long = op1 in long_vars and op2 in long_vars
            either_long = op1 in long_vars or op2 in long_vars
            if not both_long and not either_long and (op1 in int_vars or op2 in int_vars):
                findings.append(
                    FindingDraft(
                        category_code="INTEGER_OVERFLOW",
                        epistemic_layer="INFERRED_ROOT_CAUSE",
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="JAVA_INT_MUL_OVERFLOW",
                        confidence=0.86,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=idx,
                        end_line=idx,
                        explanation=f"Multiplying 32-bit int operands '{op1} * {op2}' before assigning to 'long' can overflow.",
                        corrective_action=f"Cast an operand first: (long) {op1} * {op2} or 1L * {op1} * {op2}.",
                        evidence_payload={"snippet": raw_snippet, "concept": "Integer overflow", "subcategory": "int_mul_overflow", "detection_method": "java_static_rules"},
                    )
                )

        # 4. String == / != against double-quoted literal (supports identifiers AND array/indexed expressions like `tags[i] == "ok"`)
        if _STRING_EQ_LITERAL_RE.search(line):
            findings.append(
                FindingDraft(
                    category_code="LOGICAL_ERROR",
                    epistemic_layer="STATIC_FINDING",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="JAVA_STRING_REF_EQUALITY",
                    confidence=0.90,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=idx,
                    end_line=idx,
                    explanation="Comparing a Java String with '==' or '!=' checks object identity rather than character content.",
                    corrective_action="Use .equals(...) or Objects.equals(a, b) for String equality.",
                    evidence_payload={"snippet": raw_snippet, "concept": "Strings & equality", "subcategory": "string_ref_equality", "detection_method": "java_static_rules"},
                )
            )

        # 5. String concatenation += inside a loop (literal OR non-literal RHS when LHS is a tracked String variable; silent on AC)
        if cur_depth >= 1 and verdict != "AC":
            if m_cat := _JAVA_STRING_CONCAT_RE.search(no_lit):
                lhs, rhs = m_cat.group(1), m_cat.group(2)
                if lhs in string_vars or '""' in rhs:
                    findings.append(
                        FindingDraft(
                            category_code="MEMORY_MANAGEMENT",
                            epistemic_layer="OPTIMIZATION_OPPORTUNITY",
                            source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                            rule_code="JAVA_STRING_CONCAT_LOOP",
                            confidence=0.80,
                            evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                            start_line=idx,
                            end_line=idx,
                            explanation="Repeated String '+=' inside a loop creates O(n^2) temporary String objects.",
                            corrective_action="Use StringBuilder.append(...) instead.",
                            evidence_payload={"snippet": raw_snippet, "concept": "Strings & memory", "subcategory": "string_concat_in_loop", "detection_method": "java_static_rules"},
                        )
                    )

        # 6. Scanner under TLE
        if verdict == "TLE" and "new Scanner(" in no_lit:
            findings.append(
                FindingDraft(
                    category_code="COMPLEXITY",
                    epistemic_layer="INFERRED_ROOT_CAUSE",
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="JAVA_SLOW_SCANNER",
                    confidence=0.75,
                    evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                    start_line=idx,
                    end_line=idx,
                    explanation="java.util.Scanner is slow for large competitive programming inputs.",
                    corrective_action="Switch to BufferedReader + StringTokenizer for fast I/O.",
                    evidence_payload={"snippet": raw_snippet, "concept": "Fast I/O", "subcategory": "slow_scanner_io", "detection_method": "java_static_rules"},
                )
            )

        brace_depth += no_lit.count("{") - no_lit.count("}")
        while loop_brace_stack and brace_depth < loop_brace_stack[-1]:
            loop_brace_stack.pop()
            cur_depth = max(0, cur_depth - 1)
        if method_brace_level is not None and brace_depth < method_brace_level:
            method_brace_level = None
            int_vars = set()
            long_vars = set()
            string_vars = set()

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
                evidence_payload={"concept": "Time complexity", "subcategory": "nested_loop", "detection_method": "java_static_rules", "snippet": raw_lines[0].strip() if raw_lines else ""},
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
            reason=f"Derived conservatively from comment-stripped Java structural scan (max_loop_depth={max_depth}).",
        ),
        ast_metrics={
            "max_loop_depth": max_depth,
            "loop_count": loop_count,
            "has_recursion": False,
            "has_memoization": False,
        },
    )
