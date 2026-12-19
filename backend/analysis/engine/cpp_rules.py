"""Deterministic C++ DSA static rules and conservative complexity estimator."""

import re

import tree_sitter

from analysis.models import EpistemicLayer, SubmissionMistake

from .parser import find_nodes, line_span, node_text, snippet_at, walk_nodes
from .types import ComplexityEstimate, FindingDraft

LOOP_NODE_TYPES = ("for_statement", "for_range_loop", "while_statement", "do_statement")
PRIMITIVE_TYPES = {"int", "long", "double", "float", "char", "bool", "short"}
HEAVY_CONTAINERS = ("vector<", "string", "map<", "unordered_map<", "set<", "unordered_set<")

_CONST_BOUND_RE = re.compile(r"<\s*=?\s*(\d+)\b")
_LOG_STEP_RE = re.compile(r"(\*=|/=|>>=|<<=)")
_SIZE_LEQ_RE = re.compile(r"\b([A-Za-z_]\w*)\s*<=\s*([A-Za-z_]\w*\.(?:size|length)\(\))")
_VAR_LEQ_N_RE = re.compile(r"\b([A-Za-z_]\w*)\s*<=\s*([A-Za-z_]\w*)\b")
_SHIFT_ONE_RE = re.compile(r"(?<!\d)(?:1|1U)\s*<<\s*([A-Za-z_]\w*|\d+)")
_FIXED_ARR_RE = re.compile(r"\[(\d+)\]")
_LARGE_SIZE_RE = re.compile(r"1e(\d+)|(\d{8,})")


def _is_loop(node: tree_sitter.Node) -> bool:
    return node.type in LOOP_NODE_TYPES


def _loop_nesting_depth(node: tree_sitter.Node, current: int = 0) -> int:
    next_depth = current + 1 if _is_loop(node) else current
    best = next_depth
    for child in node.children:
        best = max(best, _loop_nesting_depth(child, next_depth))
    return best


def _enclosing_loop_count(node: tree_sitter.Node) -> int:
    depth = 0
    curr = node.parent
    while curr is not None:
        if _is_loop(curr):
            depth += 1
        curr = curr.parent
    return depth


def _function_name(fn_node: tree_sitter.Node, source_bytes: bytes) -> str:
    decl = fn_node.child_by_field_name("declarator")
    if decl is None:
        return ""
    for child in walk_nodes(decl):
        if child.type == "identifier":
            return node_text(child, source_bytes)
    return ""


def _function_return_type(fn_node: tree_sitter.Node, source_bytes: bytes) -> str:
    ret_node = fn_node.child_by_field_name("type")
    if ret_node is None:
        return ""
    return node_text(ret_node, source_bytes).strip()


def compute_ast_metrics(root: tree_sitter.Node, source_bytes: bytes, lines: list[str]) -> dict:
    """Extract structural C++ AST metrics for complexity estimation and fingerprinting."""
    functions = find_nodes(root, "function_definition")
    loops = find_nodes(root, *LOOP_NODE_TYPES)
    max_depth = _loop_nesting_depth(root)

    recursive_fns: list[str] = []
    for fn in functions:
        name = _function_name(fn, source_bytes)
        if not name or name == "main":
            continue
        body = fn.child_by_field_name("body")
        if body is None:
            continue
        for call in find_nodes(body, "call_expression"):
            callee = call.child_by_field_name("function")
            if callee and node_text(callee, source_bytes).strip() == name:
                recursive_fns.append(name)
                break

    calls = find_nodes(root, "call_expression")
    has_sort = False
    for c in calls:
        callee = c.child_by_field_name("function")
        if callee:
            cname = node_text(callee, source_bytes).strip()
            if cname in {"sort", "std::sort", "stable_sort", "std::stable_sort"}:
                has_sort = True
                break

    return {
        "line_count": len(lines),
        "function_count": len(functions),
        "loop_count": len(loops),
        "max_loop_depth": max_depth,
        "has_recursion": bool(recursive_fns),
        "recursive_functions": recursive_fns,
        "has_sort": has_sort,
        "has_syntax_errors": root.has_error,
    }


def _rule_uninitialized_vars(
    root: tree_sitter.Node, source_bytes: bytes, lines: list[str]
) -> list[FindingDraft]:
    """Rule 1: Local primitive declarations without initialization read before assignment."""
    findings: list[FindingDraft] = []
    for fn in find_nodes(root, "function_definition"):
        body = fn.child_by_field_name("body")
        if body is None:
            continue
        for decl in find_nodes(body, "declaration"):
            # Skip loop headers (`for (int i = 0; ...)`) and structured declarations
            if decl.parent and decl.parent.type in LOOP_NODE_TYPES:
                continue
            type_text = ""
            uninit_names: list[tuple[str, int]] = []
            for child in decl.children:
                if child.type in ("primitive_type", "sized_type_specifier"):
                    type_text = node_text(child, source_bytes).strip()
                elif child.type == "identifier":
                    uninit_names.append((node_text(child, source_bytes), line_span(child)[0]))

            base_type = type_text.split()[0] if type_text else ""
            if base_type not in PRIMITIVE_TYPES or not uninit_names:
                continue

            fn_text = node_text(body, source_bytes)
            for var_name, line_no in uninit_names:
                # If read via `cin >> var` or assigned `var =` on an earlier line, don't flag blindly
                after_lines = "\n".join(lines[line_no:]) if line_no < len(lines) else ""
                if re.search(rf">>\s*{re.escape(var_name)}\b", fn_text):
                    continue
                if re.search(rf"\bscanf\s*\([^;]*&\s*{re.escape(var_name)}\b", fn_text):
                    continue
                if re.search(rf"\b{re.escape(var_name)}\s*=", after_lines):
                    # Still flag if used on RHS before first assignment (e.g. `ans += x;` or `return ans;`)
                    first_use = re.search(rf"\b{re.escape(var_name)}\b", after_lines)
                    first_assign = re.search(rf"\b{re.escape(var_name)}\s*=\s*", after_lines)
                    if first_assign and first_use and first_assign.start() == first_use.start():
                        continue
                findings.append(
                    FindingDraft(
                        category_code="INITIALIZATION",
                        epistemic_layer=EpistemicLayer.STATIC_FINDING,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_UNINIT_VAR",
                        confidence=0.84,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=line_no,
                        end_line=line_no,
                        evidence_payload={"variable": var_name, "snippet": snippet_at(lines, line_no)},
                        explanation=f"Local variable '{var_name}' ({type_text}) is declared without an initializer.",
                        corrective_action=f"Initialize '{var_name}' explicitly at declaration (e.g. {type_text} {var_name} = 0;).",
                    )
                )
    return findings


def _rule_loop_boundaries_and_oob(
    root: tree_sitter.Node, source_bytes: bytes, lines: list[str]
) -> list[FindingDraft]:
    """Rules 2 & 3: Off-by-one loop conditions (<= .size(), <= n on 0-indexed, raw C arrays) and i+1 OOB."""
    findings: list[FindingDraft] = []

    for fn in find_nodes(root, "function_definition"):
        body = fn.child_by_field_name("body")
        if body is None:
            continue
        fn_text = node_text(fn, source_bytes)

        # Scope vector/array sizes strictly per function (prevents cross-function collisions).
        zero_indexed_vectors: dict[str, str] = {}
        for decl in find_nodes(body, "declaration"):
            d_txt = node_text(decl, source_bytes)
            if m_vec := re.search(r"vector\s*<[^>]+>\s+([A-Za-z_]\w*)\s*\(\s*([A-Za-z_]\w*)\s*(?:,|\))", d_txt):
                # Only treat vector(n) / vector(n, val) as size n (not vector(n + 1, ...)).
                if not re.search(r"vector\s*<[^>]+>\s+[A-Za-z_]\w*\s*\(\s*[A-Za-z_]\w*\s*\+", d_txt):
                    zero_indexed_vectors[m_vec.group(1)] = m_vec.group(2)
        known_sized_vars = set(zero_indexed_vectors.values())

        array_sizes: dict[str, int] = {}
        array_size_exprs: dict[str, str] = {}
        for decl in find_nodes(body, "declaration"):
            decl_text = node_text(decl, source_bytes)
            if m := re.search(r"\b([A-Za-z_]\w*)\s*\[(\d+)\]", decl_text):
                array_sizes[m.group(1)] = int(m.group(2))
                array_size_exprs[m.group(1)] = m.group(2)
            elif m_var := re.search(r"\b(?:int|long|char|double|float|bool|auto)\s+([A-Za-z_]\w*)\s*\[([A-Za-z_]\w*)\]", decl_text):
                array_size_exprs[m_var.group(1)] = m_var.group(2)

        for loop in find_nodes(body, "for_statement"):
            loop_body = loop.child_by_field_name("body")
            cond = loop.child_by_field_name("condition")
            init = loop.child_by_field_name("initializer")
            if cond is None:
                continue

            cond_text = node_text(cond, source_bytes).strip()
            init_text = node_text(init, source_bytes).strip() if init else ""
            s_line, e_line = line_span(cond)

            if m := _SIZE_LEQ_RE.search(cond_text):
                findings.append(
                    FindingDraft(
                        category_code="BOUNDARY_CONDITIONS",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_OFF_BY_ONE_LOOP",
                        confidence=0.88,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=s_line,
                        end_line=e_line,
                        evidence_payload={"condition": cond_text, "snippet": snippet_at(lines, s_line)},
                        explanation=f"Loop condition '{cond_text}' uses '<=' against {m.group(2)}, reading one past the valid 0-based index range.",
                        corrective_action="Use strict '<' when indexing 0-based containers up to .size() or .length().",
                    )
                )
                continue

            if "= 0" in init_text or "=0" in init_text:
                if m := _VAR_LEQ_N_RE.search(cond_text):
                    idx_var, bound_var = m.group(1), m.group(2)
                    loop_body_text = node_text(loop_body, source_bytes) if loop_body else ""
                    if bound_var in known_sized_vars and re.search(rf"\[\s*{re.escape(idx_var)}\s*\]", loop_body_text):
                        findings.append(
                            FindingDraft(
                                category_code="BOUNDARY_CONDITIONS",
                                epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                                source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                                rule_code="CPP_OFF_BY_ONE_LOOP",
                                confidence=0.80,
                                evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                                start_line=s_line,
                                end_line=e_line,
                                evidence_payload={"condition": cond_text, "snippet": snippet_at(lines, s_line)},
                                explanation=f"0-indexed loop '{cond_text}' indexes with '{idx_var}' up to '{bound_var}' inclusively on a size-'{bound_var}' vector.",
                                corrective_action=f"Change '{idx_var} <= {bound_var}' to '{idx_var} < {bound_var}' or allocate size '{bound_var} + 1'.",
                            )
                        )
                        continue
                    # Check raw fixed-size or variable-sized C arrays: `for (int i = 0; i <= 5; ++i) a[i]`
                    for arr_name, sz_expr in array_size_exprs.items():
                        if re.search(rf"\b{re.escape(arr_name)}\s*\[\s*{re.escape(idx_var)}\s*\]", loop_body_text):
                            # Trigger when bound equals array size constant OR equals array size var OR equals local `int n = <size>;`
                            bound_matches = bound_var == sz_expr
                            if not bound_matches and sz_expr.isdigit():
                                bound_matches = bool(
                                    re.search(rf"\bint\s+{re.escape(bound_var)}\s*=\s*{re.escape(sz_expr)}\b", fn_text)
                                )
                            if bound_matches:
                                findings.append(
                                    FindingDraft(
                                        category_code="BOUNDARY_CONDITIONS",
                                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                                        rule_code="CPP_OFF_BY_ONE_LOOP",
                                        confidence=0.86,
                                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                                        start_line=s_line,
                                        end_line=e_line,
                                        evidence_payload={"condition": cond_text, "array": arr_name, "size": sz_expr, "snippet": snippet_at(lines, s_line)},
                                        explanation=f"0-indexed loop '{cond_text}' accesses '{arr_name}[{idx_var}]' past the end of array '{arr_name}[{sz_expr}]'.",
                                        corrective_action=f"Change '{idx_var} <= {bound_var}' to '{idx_var} < {bound_var}'.",
                                    )
                                )
                                break
                elif m_num := re.search(r"\b([A-Za-z_]\w*)\s*<=\s*(\d+)\b", cond_text):
                    idx_var, bound_num = m_num.group(1), int(m_num.group(2))
                    loop_body_text = node_text(loop_body, source_bytes) if loop_body else ""
                    for arr_name, arr_sz in array_sizes.items():
                        if bound_num >= arr_sz and re.search(rf"\b{re.escape(arr_name)}\s*\[\s*{re.escape(idx_var)}\s*\]", loop_body_text):
                            findings.append(
                                FindingDraft(
                                    category_code="BOUNDARY_CONDITIONS",
                                    epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                                    rule_code="CPP_OFF_BY_ONE_LOOP",
                                    confidence=0.89,
                                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                                    start_line=s_line,
                                    end_line=e_line,
                                    evidence_payload={"condition": cond_text, "array": arr_name, "size": arr_sz, "snippet": snippet_at(lines, s_line)},
                                    explanation=f"0-indexed loop '{cond_text}' allows '{idx_var} = {bound_num}' on array '{arr_name}[{arr_sz}]' (valid indices 0..{arr_sz - 1}).",
                                    corrective_action=f"Change '{idx_var} <= {bound_num}' to '{idx_var} < {arr_sz}'.",
                                )
                            )
                            break

            # Also handle `j <= g[0].size()` matrix inner loops
            if m_mat := re.search(r"\b([A-Za-z_]\w*)\s*<=\s*([A-Za-z_]\w*\s*\[[^\]]+\]\.(?:size|length)\(\))", cond_text):
                findings.append(
                    FindingDraft(
                        category_code="BOUNDARY_CONDITIONS",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_OFF_BY_ONE_LOOP",
                        confidence=0.88,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=s_line,
                        end_line=e_line,
                        evidence_payload={"condition": cond_text, "snippet": snippet_at(lines, s_line)},
                        explanation=f"Loop condition '{cond_text}' uses '<=' against {m_mat.group(2)}, reading one column past the end.",
                        corrective_action="Use strict '<' for 0-based 2D matrix traversal.",
                    )
                )
                continue

            # Check idx + 1 subscript access inside `idx < bound` without guard
            if loop_body is not None and "<=" not in cond_text:
                m_lt = re.search(r"\b([A-Za-z_]\w*)\s*<\s*([A-Za-z_]\w*(?:\.(?:size|length)\(\))?)", cond_text)
                if m_lt:
                    idx_var, bound_expr = m_lt.group(1), m_lt.group(2)
                    body_text = node_text(loop_body, source_bytes)
                    for sub in find_nodes(loop_body, "subscript_expression"):
                        sub_txt = node_text(sub, source_bytes)
                        if re.search(rf"\[\s*{re.escape(idx_var)}\s*\+\s*1\s*\]", sub_txt):
                            has_guard = bool(
                                re.search(rf"{re.escape(idx_var)}\s*\+\s*1\s*<", body_text)
                                or re.search(rf"{re.escape(idx_var)}\s*\+\s*1\s*<", cond_text)
                                or re.search(rf"{re.escape(bound_expr)}\s*-\s*1", cond_text)
                            )
                            if not has_guard:
                                sl, el = line_span(sub)
                                findings.append(
                                    FindingDraft(
                                        category_code="BOUNDARY_CONDITIONS",
                                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                                        rule_code="CPP_OOB_INDEX",
                                        confidence=0.78,
                                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                                        start_line=sl,
                                        end_line=el,
                                        evidence_payload={"expression": sub_txt, "snippet": snippet_at(lines, sl)},
                                        explanation=f"Subscript '{sub_txt}' accesses '{idx_var} + 1' inside loop bounded by '{cond_text}' without an explicit guard.",
                                        corrective_action=f"Stop the loop at '{bound_expr} - 1' or guard '{idx_var} + 1 < {bound_expr}' before indexing.",
                                    )
                                )
                                break

        # Check fixed-size local array constant out-of-bounds access strictly within function scope
        for sub in find_nodes(body, "subscript_expression"):
            txt = node_text(sub, source_bytes)
            if m := re.match(r"([A-Za-z_]\w*)\s*\[(\d+)\]$", txt.strip()):
                arr_name, idx_val = m.group(1), int(m.group(2))
                if arr_name in array_sizes and idx_val >= array_sizes[arr_name]:
                    sl, el = line_span(sub)
                    findings.append(
                        FindingDraft(
                            category_code="BOUNDARY_CONDITIONS",
                            epistemic_layer=EpistemicLayer.STATIC_FINDING,
                            source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                            rule_code="CPP_OOB_INDEX",
                            confidence=0.92,
                            evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                            start_line=sl,
                            end_line=el,
                            evidence_payload={"expression": txt, "declared_size": array_sizes[arr_name]},
                            explanation=f"Constant index {idx_val} is out of bounds for array '{arr_name}' of size {array_sizes[arr_name]}.",
                            corrective_action="Ensure indices remain strictly within [0, size - 1].",
                        )
                    )

    return findings


def _rule_integer_overflow(
    root: tree_sitter.Node, source_bytes: bytes, lines: list[str]
) -> list[FindingDraft]:
    """Rule 4: 32-bit int shift (1 << k), int*int into 64-bit, or accumulate(..., 0)."""
    findings: list[FindingDraft] = []
    full_text = source_bytes.decode("utf-8", errors="replace")

    # Collect declared 32-bit `int` variable identifiers (excluding `long long`)
    int32_vars: set[str] = set()
    for decl in find_nodes(root, "declaration", "parameter_declaration"):
        d_txt = node_text(decl, source_bytes)
        if re.match(r"^\s*(?:const\s+)?int\b", d_txt) and "long" not in d_txt:
            for ident in re.findall(r"\b([A-Za-z_]\w*)\b", re.sub(r"^\s*(?:const\s+)?int\b", "", d_txt)):
                if ident not in {"main", "vector", "std"}:
                    int32_vars.add(ident)

    # 1 << k without 1LL
    for bin_expr in find_nodes(root, "binary_expression"):
        txt = node_text(bin_expr, source_bytes).strip()
        if m := _SHIFT_ONE_RE.search(txt):
            rhs = m.group(1)
            is_large_const = rhs.isdigit() and int(rhs) >= 31
            is_var_shift = not rhs.isdigit()
            if is_large_const or is_var_shift:
                sl, el = line_span(bin_expr)
                findings.append(
                    FindingDraft(
                        category_code="INTEGER_OVERFLOW",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_INT_SHIFT_OVERFLOW",
                        confidence=0.88 if is_large_const else 0.72,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH if is_large_const else SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"expression": txt, "snippet": snippet_at(lines, sl)},
                        explanation=f"32-bit shift '{txt}' overflows signed int for shifts >= 31.",
                        corrective_action="Use '1LL << ...' for 64-bit bitmasks.",
                    )
                )

    # int * int multiplication (incl. n * (n + 1)) without 1LL/long long cast, scoped per function
    for fn in find_nodes(root, "function_definition"):
        fn_ret = _function_return_type(fn, source_bytes)
        fn_body = fn.child_by_field_name("body")
        if fn_body is None:
            continue
        fn_int32: set[str] = set()
        for decl in find_nodes(fn, "parameter_declaration", "declaration"):
            d_txt = node_text(decl, source_bytes).strip()
            if re.match(r"^(?:const\s+)?int\b", d_txt) and "long" not in d_txt:
                for ch in decl.children:
                    if ch.type == "identifier":
                        fn_int32.add(node_text(ch, source_bytes))
                    elif ch.type == "init_declarator":
                        dname = ch.child_by_field_name("declarator")
                        if dname and dname.type == "identifier":
                            fn_int32.add(node_text(dname, source_bytes))

        for decl in find_nodes(fn_body, "declaration"):
            d_txt = node_text(decl, source_bytes)
            if "long long" in d_txt or "int64_t" in d_txt:
                for mul in find_nodes(decl, "binary_expression"):
                    if mul.child_by_field_name("operator") is None:
                        continue
                    op = node_text(mul.child_by_field_name("operator"), source_bytes).strip()
                    if op != "*":
                        continue
                    m_txt = node_text(mul, source_bytes)
                    if any(tok in m_txt.lower() for tok in ("1ll", "long long", "int64_t")):
                        continue
                    left = mul.child_by_field_name("left")
                    right = mul.child_by_field_name("right")
                    if left is None or right is None:
                        continue
                    l_idents = set(re.findall(r"\b([A-Za-z_]\w*)\b", node_text(left, source_bytes)))
                    r_idents = set(re.findall(r"\b([A-Za-z_]\w*)\b", node_text(right, source_bytes)))
                    if (l_idents and l_idents <= fn_int32) and (r_idents and r_idents <= fn_int32):
                        sl, el = line_span(mul)
                        findings.append(
                            FindingDraft(
                                category_code="INTEGER_OVERFLOW",
                                epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                                source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                                rule_code="CPP_INT_MUL_OVERFLOW",
                                confidence=0.83,
                                evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                                start_line=sl,
                                end_line=el,
                                evidence_payload={"expression": m_txt, "snippet": snippet_at(lines, sl)},
                                explanation=f"Multiplying 32-bit int operands '{m_txt}' overflows before widening to 64-bit.",
                                corrective_action=f"Cast before multiplying (e.g., 1LL * {node_text(left, source_bytes).strip()} * {node_text(right, source_bytes).strip()}).",
                            )
                        )
                        break

        # std::accumulate(..., 0) instead of 0LL when result expects 64-bit
        for call in find_nodes(fn_body, "call_expression"):
            c_txt = node_text(call, source_bytes)
            if not re.search(r"\baccumulate\s*\([^,]+,[^,]+,\s*0\s*\)", c_txt):
                continue
            parent_decl = call.parent
            while parent_decl is not None and parent_decl.type not in ("declaration", "return_statement", "compound_statement"):
                parent_decl = parent_decl.parent
            assigned_to_ll = (
                parent_decl is not None
                and parent_decl.type == "declaration"
                and any(tok in node_text(parent_decl, source_bytes) for tok in ("long long", "int64_t"))
            )
            returned_as_ll = (
                parent_decl is not None
                and parent_decl.type == "return_statement"
                and ("long long" in fn_ret or "int64_t" in fn_ret)
            )
            if assigned_to_ll or returned_as_ll:
                sl, el = line_span(call)
                findings.append(
                    FindingDraft(
                        category_code="INTEGER_OVERFLOW",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_ACCUMULATE_INT_OVERFLOW",
                        confidence=0.80,
                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"expression": c_txt, "snippet": snippet_at(lines, sl)},
                        explanation="std::accumulate with initial value '0' performs 32-bit addition even if returned as long long.",
                        corrective_action="Pass '0LL' as the third argument to std::accumulate.",
                    )
                )

    return findings


def _stmt_definitely_returns(node: tree_sitter.Node | None, source_bytes: bytes) -> bool:
    """Conservatively check if a statement guarantees a return along all paths."""
    if node is None:
        return False
    if node.type == "return_statement":
        return True
    if node.type == "compound_statement":
        return any(_stmt_definitely_returns(c, source_bytes) for c in node.children)
    if node.type == "if_statement":
        cons = node.child_by_field_name("consequence")
        alt = node.child_by_field_name("alternative")
        if alt is not None and alt.type == "else_clause":
            alt_inner = next((c for c in alt.children if c.type != "else"), None)
            return _stmt_definitely_returns(cons, source_bytes) and _stmt_definitely_returns(
                alt_inner, source_bytes
            )
        return False
    if node.type == "switch_statement":
        body = node.child_by_field_name("body")
        if body is None:
            return False
        has_default = False
        all_cases_return = True
        for case in body.children:
            if case.type == "case_statement":
                txt = node_text(case, source_bytes).lstrip()
                if txt.startswith("default:"):
                    has_default = True
                if not find_nodes(case, "return_statement"):
                    all_cases_return = False
        return has_default and all_cases_return
    return False


def _rule_missing_return(
    root: tree_sitter.Node, source_bytes: bytes, lines: list[str]
) -> list[FindingDraft]:
    """Rule 5: Non-void function (excluding main) lacking guaranteed return paths."""
    findings: list[FindingDraft] = []
    for fn in find_nodes(root, "function_definition"):
        name = _function_name(fn, source_bytes)
        ret_type = _function_return_type(fn, source_bytes)
        if not name or name == "main" or not ret_type or ret_type == "void":
            continue
        body = fn.child_by_field_name("body")
        if body is None:
            continue

        if not _stmt_definitely_returns(body, source_bytes):
            sl, el = line_span(fn)
            findings.append(
                FindingDraft(
                    category_code="IMPLEMENTATION_ERROR",
                    epistemic_layer=EpistemicLayer.STATIC_FINDING,
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="CPP_MISSING_RETURN",
                    confidence=0.86,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=sl,
                    end_line=sl,
                    evidence_payload={"function": name, "return_type": ret_type},
                    explanation=f"Non-void function '{name}' (returns {ret_type}) has no guaranteed return statement along all control-flow paths.",
                    corrective_action="Ensure every execution path (including else/default branches) ends with a return statement.",
                )
            )
    return findings


def _rule_vector_and_memory(
    root: tree_sitter.Node, source_bytes: bytes, lines: list[str]
) -> list[FindingDraft]:
    """Rule 6: Suspicious vector initialization, VLA, memset trap, or oversized allocation."""
    findings: list[FindingDraft] = []
    full_text = source_bytes.decode("utf-8", errors="replace")

    for decl in find_nodes(root, "declaration"):
        d_txt = node_text(decl, source_bytes)
        sl, el = line_span(decl)

        # vector<int> v(n) + later v.push_back(...)
        if m := re.search(r"vector\s*<[^>]+>\s+([A-Za-z_]\w*)\s*\(\s*(\w+)\s*\)", d_txt):
            vec_name = m.group(1)
            if re.search(rf"\b{re.escape(vec_name)}\.push_back\s*\(", full_text):
                findings.append(
                    FindingDraft(
                        category_code="INITIALIZATION",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_SUSPICIOUS_VEC_INIT",
                        confidence=0.76,
                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"vector": vec_name, "snippet": snippet_at(lines, sl)},
                        explanation=f"Vector '{vec_name}' is pre-sized in declaration and also appended via push_back(), leaving leading zeros.",
                        corrective_action=f"Either assign '{vec_name}[i] = ...' after pre-sizing or omit initial size when using push_back().",
                    )
                )

        # Huge static/vector allocation (>= 1e8) — inspect ONLY the SIZE expression, not fill value!
        size_expr = ""
        if m_vec_sz := re.search(r"vector\s*<[^>]+>\s+[A-Za-z_]\w*\s*\(\s*([^,)\s]+)", d_txt):
            size_expr = m_vec_sz.group(1)
        elif m_arr_sz := re.search(r"\[([^\]]+)\]", d_txt):
            size_expr = m_arr_sz.group(1).strip()
        if size_expr and (m := _LARGE_SIZE_RE.search(size_expr)):
            exp = int(m.group(1)) if m.group(1) else len(m.group(2)) - 1
            if exp >= 8:
                findings.append(
                    FindingDraft(
                        category_code="MEMORY_MANAGEMENT",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_OVERSIZED_ALLOC",
                        confidence=0.84,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"size_expr": size_expr, "snippet": snippet_at(lines, sl)},
                        explanation=f"Allocation size '{size_expr}' (~10^{exp} elements) likely exceeds typical 256 MB judge memory limits.",
                        corrective_action="Reduce state dimensions, compress coordinates, or optimize space (e.g. rolling DP).",
                    )
                )

    for call in find_nodes(root, "call_expression"):
        c_txt = node_text(call, source_bytes)
        if m := re.search(r"\bmemset\s*\([^,]+,\s*([^,]+),", c_txt):
            fill_val = m.group(1).strip()
            if fill_val not in {"0", "-1", "0x3f", "0x3f3f3f3f", "false"}:
                sl, el = line_span(call)
                findings.append(
                    FindingDraft(
                        category_code="INITIALIZATION",
                        epistemic_layer=EpistemicLayer.STATIC_FINDING,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_MEMSET_TRAP",
                        confidence=0.90,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"expression": c_txt},
                        explanation=f"memset fills bytes rather than elements; passing '{fill_val}' corrupts multi-byte ints.",
                        corrective_action="Use std::fill / std::vector::assign for non-zero/non-(-1) initialization.",
                    )
                )

    return findings


def _rule_unnecessary_aux_ds_copies(
    root: tree_sitter.Node, source_bytes: bytes, lines: list[str]
) -> list[FindingDraft]:
    """Rule 7: Passing heavy STL containers by value in helper functions."""
    findings: list[FindingDraft] = []
    for fn in find_nodes(root, "function_definition"):
        name = _function_name(fn, source_bytes)
        if name == "main":
            continue
        declarator = fn.child_by_field_name("declarator")
        if declarator is None:
            continue
        param_list = next(
            (c for c in walk_nodes(declarator) if c.type == "parameter_list"),
            None,
        )
        if param_list is None:
            continue
        params = [c for c in param_list.children if c.type == "parameter_declaration"]
        for param in params:
            p_txt = node_text(param, source_bytes)
            if any(c in p_txt for c in HEAVY_CONTAINERS) and "&" not in p_txt and "*" not in p_txt:
                sl, el = line_span(param)
                findings.append(
                    FindingDraft(
                        category_code="MEMORY_MANAGEMENT",
                        epistemic_layer=EpistemicLayer.OPTIMIZATION_OPPORTUNITY,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_PASS_CONTAINER_BY_VALUE",
                        confidence=0.85,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"parameter": p_txt, "function": name},
                        explanation=f"Container parameter '{p_txt}' in '{name}' is passed by value, copying O(n) elements per call.",
                        corrective_action="Pass read-only containers as 'const &', or '&' when mutating in place.",
                    )
                )
    return findings


def _rule_nested_loops_and_redundant_compute(
    root: tree_sitter.Node,
    source_bytes: bytes,
    lines: list[str],
    verdict: str,
) -> list[FindingDraft]:
    """Rules 8, 11, 12: Suspicious nested loops (cautious!), redundant loop calls, linear find in loop."""
    findings: list[FindingDraft] = []
    is_tle = verdict == "TLE"

    # Rule 8: Suspicious nested loops — inspect bounds before assuming O(n^2)
    for loop in find_nodes(root, *LOOP_NODE_TYPES):
        enclosing = _enclosing_loop_count(loop)
        if enclosing != 1:
            continue
        outer = loop.parent
        while outer and not _is_loop(outer):
            outer = outer.parent
        if outer is None:
            continue

        inner_txt = node_text(loop, source_bytes)
        inner_header = inner_txt.split("{", 1)[0]
        # Exclude constant-bounded inner loops (e.g., j < 26) and logarithmic steps (j *= 2)
        const_match = _CONST_BOUND_RE.search(inner_header)
        if const_match and int(const_match.group(1)) <= 64:
            continue
        if _LOG_STEP_RE.search(inner_header):
            continue

        # Exclude obvious amortized two-pointer where inner while advances outer index
        if loop.type == "while_statement" and re.search(r"\b([A-Za-z_]\w*)\+\+", inner_txt):
            outer_header = node_text(outer, source_bytes).split("{", 1)[0]
            outer_idx = re.search(r"\b([A-Za-z_]\w*)\s*<", outer_header)
            if outer_idx and f"{outer_idx.group(1)}++" in inner_txt:
                continue

        sl, el = line_span(loop)
        max_sub_depth = _loop_nesting_depth(outer)
        if max_sub_depth >= 3 or is_tle:
            findings.append(
                FindingDraft(
                    category_code="COMPLEXITY",
                    epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="CPP_SUSPICIOUS_NESTED_LOOP",
                    confidence=0.82 if is_tle else 0.68,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH if is_tle else SubmissionMistake.EvidenceLevel.MEDIUM,
                    start_line=sl,
                    end_line=sl,
                    evidence_payload={"nesting_depth": max_sub_depth, "snippet": snippet_at(lines, sl)},
                    explanation=f"Nested loop (depth {max_sub_depth}) without constant or logarithmic bound detected"
                    + (" on a TLE submission." if is_tle else "."),
                    corrective_action="Verify input bounds; consider hashing, prefix sums, sorting + two pointers, or binary search.",
                )
            )
        else:
            findings.append(
                FindingDraft(
                    category_code="COMPLEXITY",
                    epistemic_layer=EpistemicLayer.OPTIMIZATION_OPPORTUNITY,
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="CPP_NESTED_LOOP_REVIEW",
                    confidence=0.55,
                    evidence_level=SubmissionMistake.EvidenceLevel.LOW,
                    start_line=sl,
                    end_line=sl,
                    evidence_payload={"nesting_depth": max_sub_depth, "snippet": snippet_at(lines, sl)},
                    explanation="Nested loop present; verify whether outer * inner iterations stay within ~10^7 operations.",
                    corrective_action="Confirm inner bound is small or replace linear inner scan if constraints reach 10^5.",
                )
            )

    # Rule 11: Redundant computations (`strlen(s)` in loop condition or `sort()` inside loop)
    for loop in find_nodes(root, "for_statement", "while_statement"):
        cond = loop.child_by_field_name("condition")
        if cond and "strlen(" in node_text(cond, source_bytes):
            sl, el = line_span(cond)
            findings.append(
                FindingDraft(
                    category_code="COMPLEXITY",
                    epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="CPP_STRLEN_IN_LOOP",
                    confidence=0.92,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=sl,
                    end_line=el,
                    evidence_payload={"snippet": snippet_at(lines, sl)},
                    explanation="Calling strlen() in loop condition re-scans the C-string on every iteration, turning O(n) into O(n^2).",
                    corrective_action="Cache strlen() once before the loop or use std::string::size().",
                )
            )

    for call in find_nodes(root, "call_expression"):
        c_txt = node_text(call, source_bytes)
        if _enclosing_loop_count(call) >= 1:
            if re.match(r"^(?:std::)?sort\s*\(", c_txt.strip()):
                sl, el = line_span(call)
                findings.append(
                    FindingDraft(
                        category_code="COMPLEXITY",
                        epistemic_layer=EpistemicLayer.OPTIMIZATION_OPPORTUNITY if not is_tle else EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_SORT_INSIDE_LOOP",
                        confidence=0.78 if is_tle else 0.62,
                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"snippet": snippet_at(lines, sl)},
                        explanation="Sorting inside a loop repeats O(k log k) work per iteration.",
                        corrective_action="Check if sorting once outside the loop or maintaining a heap/multiset avoids repeated sorts.",
                    )
                )
            elif re.match(r"^(?:std::)?find\s*\(", c_txt.strip()):
                sl, el = line_span(call)
                findings.append(
                    FindingDraft(
                        category_code="DATA_STRUCTURE_SELECTION",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE if is_tle else EpistemicLayer.OPTIMIZATION_OPPORTUNITY,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_LINEAR_FIND_IN_LOOP",
                        confidence=0.76,
                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"snippet": snippet_at(lines, sl)},
                        explanation="Linear std::find() called inside a loop yields O(n) per iteration.",
                        corrective_action="Use an unordered_set / unordered_map or binary_search on sorted data for faster lookup.",
                    )
                )

    return findings


def _rule_recursion_and_infinite_loops(
    root: tree_sitter.Node, source_bytes: bytes, lines: list[str]
) -> list[FindingDraft]:
    """Rules 9 & 10: Missing recursive base cases, unmemoized branching, and infinite loop risks."""
    findings: list[FindingDraft] = []

    for fn in find_nodes(root, "function_definition"):
        name = _function_name(fn, source_bytes)
        if not name or name == "main":
            continue
        body = fn.child_by_field_name("body")
        if body is None:
            continue

        self_calls = [
            c
            for c in find_nodes(body, "call_expression")
            if (callee := c.child_by_field_name("function"))
            and node_text(callee, source_bytes).strip() == name
        ]
        if not self_calls:
            continue

        first_call_line = line_span(self_calls[0])[0]
        returns = find_nodes(body, "return_statement")
        has_base_return_before_call = any(line_span(r)[0] < first_call_line for r in returns)

        # Also check conditional early return or if-guarded recursion (`if (cond) dfs(...)`)
        body_text = node_text(body, source_bytes)
        has_if_guard = bool(find_nodes(body, "if_statement"))
        if not has_base_return_before_call and not has_if_guard:
            sl, _ = line_span(fn)
            findings.append(
                FindingDraft(
                    category_code="RECURSION",
                    epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="CPP_RECURSION_NO_BASE",
                    confidence=0.88,
                    evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                    start_line=sl,
                    end_line=first_call_line,
                    evidence_payload={"function": name, "snippet": snippet_at(lines, sl)},
                    explanation=f"Recursive function '{name}' invokes itself without an observable conditional base-case return.",
                    corrective_action="Add an explicit base case at the top of the recursive function.",
                )
            )
        elif len(self_calls) >= 2 and "[" not in body_text and "memo" not in body_text.lower() and "dp" not in body_text.lower():
            sl, _ = line_span(fn)
            findings.append(
                FindingDraft(
                    category_code="COMPLEXITY",
                    epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                    rule_code="CPP_UNMEMOIZED_RECURSION",
                    confidence=0.74,
                    evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                    start_line=sl,
                    end_line=first_call_line,
                    evidence_payload={"function": name, "branch_calls": len(self_calls)},
                    explanation=f"Function '{name}' makes {len(self_calls)} recursive calls without visible memoization/DP table.",
                    corrective_action="Verify whether overlapping subproblems cause exponential O(2^n) runtime and memoize if needed.",
                )
            )

    # Rule 10: while(true) without break/return or binary search mid-stagnation (`l = mid`)
    for wh in find_nodes(root, "while_statement"):
        cond = wh.child_by_field_name("condition")
        body = wh.child_by_field_name("body")
        if cond is None or body is None:
            continue
        cond_txt = node_text(cond, source_bytes).strip()
        body_txt = node_text(body, source_bytes)
        sl, el = line_span(wh)

        if cond_txt in {"(true)", "(1)", "true", "1"}:
            has_exit = bool(find_nodes(body, "break_statement", "return_statement")) or "exit(" in body_txt
            if not has_exit:
                findings.append(
                    FindingDraft(
                        category_code="LOGICAL_ERROR",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_INFINITE_LOOP_RISK",
                        confidence=0.90,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=sl,
                        end_line=sl,
                        evidence_payload={"snippet": snippet_at(lines, sl)},
                        explanation="Infinite loop 'while (true)' contains no visible break or return statement.",
                        corrective_action="Add a terminating condition or break/return path.",
                    )
                )
        elif re.search(r"\bmid\b", body_txt) and re.search(r"\bl\s*<\s*r\b|\blo\s*<\s*hi\b|\bleft\s*<\s*right\b", cond_txt):
            # Classic binary search bug: l = mid with floor mid = (l + r) / 2
            compact_body = body_txt.replace(" ", "")
            has_ceil_mid = "+1)/2" in compact_body or "+1)>>1" in compact_body
            if re.search(r"\b(l|lo|left)\s*=\s*mid\s*;", body_txt) and not has_ceil_mid:
                findings.append(
                    FindingDraft(
                        category_code="BOUNDARY_CONDITIONS",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_BSEARCH_INFINITE_LOOP",
                        confidence=0.82,
                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"snippet": snippet_at(lines, sl)},
                        explanation="Binary search assigns 'l = mid' without ceiling mid ((l + r + 1) / 2), which can loop infinitely when r == l + 1.",
                        corrective_action="Use upper-mid '(l + r + 1) / 2' when shrinking with 'l = mid', or shrink with 'l = mid + 1'.",
                    )
                )
            elif re.search(r"\b(r|hi|right)\s*=\s*mid\s*;", body_txt) and has_ceil_mid:
                findings.append(
                    FindingDraft(
                        category_code="BOUNDARY_CONDITIONS",
                        epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_BSEARCH_INFINITE_LOOP",
                        confidence=0.82,
                        evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"snippet": snippet_at(lines, sl)},
                        explanation="Binary search assigns 'r = mid' while using ceiling mid ((l + r + 1) / 2), which can loop infinitely when r == l + 1.",
                        corrective_action="Use floor mid '(l + r) / 2' when shrinking with 'r = mid', or shrink with 'r = mid - 1'.",
                    )
                )

    # Rule 13: Accidental assignment in if condition, literal div-by-zero, and int-div assigned to double
    for if_node in find_nodes(root, "if_statement"):
        cond = if_node.child_by_field_name("condition")
        if cond is None:
            continue
        for assign in find_nodes(cond, "assignment_expression"):
            op_node = assign.child_by_field_name("operator")
            if op_node and node_text(op_node, source_bytes).strip() == "=":
                sl, el = line_span(assign)
                expr_txt = node_text(assign, source_bytes).strip()
                findings.append(
                    FindingDraft(
                        category_code="LOGICAL_ERROR",
                        epistemic_layer=EpistemicLayer.STATIC_FINDING,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_ASSIGN_IN_CONDITION",
                        confidence=0.84,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"expression": expr_txt, "snippet": snippet_at(lines, sl)},
                        explanation=f"Condition performs assignment '{expr_txt}' using '=' instead of equality comparison '=='.",
                        corrective_action=f"Replace '=' with '==' if you intended to compare.",
                    )
                )

    for bin_expr in find_nodes(root, "binary_expression"):
        op_node = bin_expr.child_by_field_name("operator")
        right = bin_expr.child_by_field_name("right")
        if op_node and right and node_text(op_node, source_bytes).strip() == "/":
            if node_text(right, source_bytes).strip() == "0":
                sl, el = line_span(bin_expr)
                findings.append(
                    FindingDraft(
                        category_code="LOGICAL_ERROR",
                        epistemic_layer=EpistemicLayer.STATIC_FINDING,
                        source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                        rule_code="CPP_DIV_BY_ZERO",
                        confidence=0.95,
                        evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                        start_line=sl,
                        end_line=el,
                        evidence_payload={"expression": node_text(bin_expr, source_bytes).strip()},
                        explanation="Expression divides directly by literal 0 (undefined behavior / runtime error).",
                        corrective_action="Guard divisor against zero before dividing.",
                    )
                )

    for fn in find_nodes(root, "function_definition"):
        int_vars: set[str] = set()
        for decl in find_nodes(fn, "parameter_declaration", "declaration"):
            d_txt = node_text(decl, source_bytes).strip()
            if re.match(r"^(?:const\s+)?(?:int|long)\b", d_txt):
                for ch in decl.children:
                    if ch.type == "identifier":
                        int_vars.add(node_text(ch, source_bytes))
                    elif ch.type == "init_declarator":
                        dn = ch.child_by_field_name("declarator")
                        if dn and dn.type == "identifier":
                            int_vars.add(node_text(dn, source_bytes))
        body = fn.child_by_field_name("body")
        if body is None:
            continue
        for decl in find_nodes(body, "declaration"):
            d_txt = node_text(decl, source_bytes).strip()
            if re.match(r"^(?:double|float)\b", d_txt) and "(double)" not in d_txt and "static_cast<double>" not in d_txt:
                for div_expr in find_nodes(decl, "binary_expression"):
                    op_n = div_expr.child_by_field_name("operator")
                    l_n = div_expr.child_by_field_name("left")
                    r_n = div_expr.child_by_field_name("right")
                    if op_n and l_n and r_n and node_text(op_n, source_bytes).strip() == "/":
                        lt = node_text(l_n, source_bytes).strip()
                        rt = node_text(r_n, source_bytes).strip()
                        if (lt in int_vars or lt.isdigit()) and (rt in int_vars or rt.isdigit()):
                            sl, el = line_span(div_expr)
                            findings.append(
                                FindingDraft(
                                    category_code="LOGICAL_ERROR",
                                    epistemic_layer=EpistemicLayer.INFERRED_ROOT_CAUSE,
                                    source_tool=SubmissionMistake.SourceTool.DSA_RULE_ENGINE,
                                    rule_code="CPP_INTEGER_DIVISION_LOSS",
                                    confidence=0.80,
                                    evidence_level=SubmissionMistake.EvidenceLevel.MEDIUM,
                                    start_line=sl,
                                    end_line=el,
                                    evidence_payload={"expression": node_text(div_expr, source_bytes).strip()},
                                    explanation=f"Integer division '{lt} / {rt}' truncates fractional precision before storing into floating-point variable.",
                                    corrective_action=f"Cast an operand first: static_cast<double>({lt}) / {rt}.",
                                )
                            )
                            break

    return findings


def estimate_cpp_complexity(
    root: tree_sitter.Node, source_bytes: bytes, ast_metrics: dict
) -> ComplexityEstimate:
    """
    Conservative asymptotic complexity estimator.
    Refuses to blindly label every nested loop O(n^2) and emits INSUFFICIENT_EVIDENCE
    when loop bounds or recursion structure are ambiguous.
    """
    if ast_metrics.get("has_syntax_errors"):
        return ComplexityEstimate(
            time_complexity="INSUFFICIENT_EVIDENCE",
            space_complexity="INSUFFICIENT_EVIDENCE",
            reason="C++ syntax errors prevent reliable structural complexity estimation.",
        )

    max_depth = ast_metrics.get("max_loop_depth", 0)
    has_recursion = ast_metrics.get("has_recursion", False)
    has_sort = ast_metrics.get("has_sort", False)

    # Space complexity estimate
    full_text = source_bytes.decode("utf-8", errors="replace")
    if re.search(r"vector\s*<\s*vector\s*<", full_text):
        space_est = "O(n * m) / 2D allocation"
    elif "vector<" in full_text or re.search(r"\[\s*[A-Za-z_]\w*\s*\]", full_text):
        space_est = "O(n)"
    elif has_recursion:
        space_est = "O(depth) stack"
    else:
        space_est = "O(1)"

    if has_recursion:
        return ComplexityEstimate(
            time_complexity="INSUFFICIENT_EVIDENCE",
            space_complexity=space_est,
            reason="Recursive calls depend on branching factor and state memoization; cannot prove time bound statically.",
        )

    if max_depth == 0:
        time_est = "O(n log n)" if has_sort else "O(1)"
        reason = "Sort call detected without loops." if has_sort else "No loops or recursion detected."
        return ComplexityEstimate(time_complexity=time_est, space_complexity=space_est, reason=reason)

    if max_depth == 1:
        loops = find_nodes(root, *LOOP_NODE_TYPES)
        all_log = loops and all(_LOG_STEP_RE.search(node_text(lp, source_bytes).split("{", 1)[0]) for lp in loops)
        if all_log:
            return ComplexityEstimate(
                time_complexity="O(log n)",
                space_complexity=space_est,
                reason="Single loop advances via multiplicative/divisive/bit-shift step.",
            )
        time_est = "O(n log n)" if has_sort else "O(n)"
        reason = "Single-level loop" + (" combined with std::sort." if has_sort else " over linear input bounds.")
        return ComplexityEstimate(time_complexity=time_est, space_complexity=space_est, reason=reason)

    # Nested loops (depth >= 2): inspect carefully rather than assuming O(n^2)
    loops = find_nodes(root, *LOOP_NODE_TYPES)
    non_trivial_nested = False
    for lp in loops:
        if _enclosing_loop_count(lp) >= 1:
            hdr = node_text(lp, source_bytes).split("{", 1)[0]
            cm = _CONST_BOUND_RE.search(hdr)
            if cm and int(cm.group(1)) <= 64:
                continue
            if _LOG_STEP_RE.search(hdr):
                return ComplexityEstimate(
                    time_complexity="O(n log n)",
                    space_complexity=space_est,
                    reason="Nested loop uses a logarithmic step (*=, /=, >>=).",
                )
            non_trivial_nested = True

    if not non_trivial_nested:
        return ComplexityEstimate(
            time_complexity="O(n)" if not has_sort else "O(n log n)",
            space_complexity=space_est,
            reason="Inner loop is bounded by a small constant; effective asymptotic scaling stays linear.",
        )

    if max_depth == 2:
        return ComplexityEstimate(
            time_complexity="INSUFFICIENT_EVIDENCE (up to O(n^2) if bounds are independent)",
            space_complexity=space_est,
            reason="Depth-2 nested loop detected; exact complexity depends on whether inner pointer/bound amortizes or scales with n.",
        )

    return ComplexityEstimate(
        time_complexity=f"INSUFFICIENT_EVIDENCE (depth-{max_depth} loop nesting)",
        space_complexity=space_est,
        reason=f"Depth-{max_depth} nested loops detected; exact runtime depends on runtime bounds.",
    )


def run_cpp_dsa_rules(
    root: tree_sitter.Node,
    source_bytes: bytes,
    lines: list[str],
    *,
    verdict: str = "UNKNOWN",
) -> list[FindingDraft]:
    """Run all 12 deterministic C++ DSA static rules on a parsed Tree-sitter AST."""
    findings: list[FindingDraft] = []
    findings.extend(_rule_uninitialized_vars(root, source_bytes, lines))
    findings.extend(_rule_loop_boundaries_and_oob(root, source_bytes, lines))
    findings.extend(_rule_integer_overflow(root, source_bytes, lines))
    findings.extend(_rule_missing_return(root, source_bytes, lines))
    findings.extend(_rule_vector_and_memory(root, source_bytes, lines))
    findings.extend(_rule_unnecessary_aux_ds_copies(root, source_bytes, lines))
    findings.extend(_rule_nested_loops_and_redundant_compute(root, source_bytes, lines, verdict))
    findings.extend(_rule_recursion_and_infinite_loops(root, source_bytes, lines))
    return findings
