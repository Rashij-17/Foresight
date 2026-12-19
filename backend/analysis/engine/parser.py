"""In-process Tree-sitter C++ AST parser for untrusted source text."""

from functools import lru_cache
from typing import Iterator

import tree_sitter
import tree_sitter_cpp

from submissions.models import MAX_SOURCE_CODE_BYTES

MAX_SOURCE_LINES = 5000


class UntrustedCodeValidationError(ValueError):
    """Raised when source text violates size or encoding safety limits."""


@lru_cache(maxsize=1)
def get_cpp_parser() -> tree_sitter.Parser:
    """Return cached Tree-sitter C++ parser instance."""
    language = tree_sitter.Language(tree_sitter_cpp.language())
    return tree_sitter.Parser(language)


def parse_cpp_ast(source_code: str) -> tuple[tree_sitter.Tree, bytes, list[str]]:
    """
    Validate size/line caps and parse C++ source into a Tree-sitter AST.
    Source code is strictly treated as untrusted bytes and never executed.
    """
    if not isinstance(source_code, str) or not source_code.strip():
        raise UntrustedCodeValidationError("Source code is empty.")

    source_bytes = source_code.encode("utf-8")
    if len(source_bytes) > MAX_SOURCE_CODE_BYTES:
        raise UntrustedCodeValidationError(
            f"Source code exceeds {MAX_SOURCE_CODE_BYTES // 1024} KB limit."
        )

    lines = source_code.splitlines()
    if len(lines) > MAX_SOURCE_LINES:
        raise UntrustedCodeValidationError(
            f"Source code exceeds {MAX_SOURCE_LINES} lines limit."
        )

    tree = get_cpp_parser().parse(source_bytes)
    return tree, source_bytes, lines


def walk_nodes(root: tree_sitter.Node) -> Iterator[tree_sitter.Node]:
    """Depth-first iterative AST walk (safe against deep recursion)."""
    stack = [root]
    while stack:
        node = stack.pop()
        yield node
        for child in reversed(node.children):
            stack.append(child)


def find_nodes(root: tree_sitter.Node, *node_types: str) -> list[tree_sitter.Node]:
    """Return all descendant nodes matching any of node_types in source order."""
    wanted = set(node_types)
    return [node for node in walk_nodes(root) if node.type in wanted]


def node_text(node: tree_sitter.Node, source_bytes: bytes) -> str:
    """Decode UTF-8 slice corresponding to an AST node."""
    return source_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="replace")


def line_span(node: tree_sitter.Node) -> tuple[int, int]:
    """Return 1-based (start_line, end_line) for a Tree-sitter node."""
    return node.start_point[0] + 1, node.end_point[0] + 1


def snippet_at(lines: list[str], line_no: int) -> str:
    """Return trimmed single line snippet for 1-based line number."""
    if 1 <= line_no <= len(lines):
        return lines[line_no - 1].strip()[:200]
    return ""


class AstIndex:
    """
    Single-pass per-submission AST index to avoid repeated full-tree walks.
    Strictly scoped to one parse invocation — never cached globally.
    """

    def __init__(self, root: tree_sitter.Node) -> None:
        self.root = root
        self.by_type: dict[str, list[tree_sitter.Node]] = {}
        self.by_node_id_depth: dict[int, int] = {}
        loop_types = {"for_statement", "for_range_loop", "while_statement", "do_statement"}
        stack: list[tuple[tree_sitter.Node, int]] = [(root, 0)]
        while stack:
            node, loop_depth = stack.pop()
            self.by_type.setdefault(node.type, []).append(node)
            self.by_node_id_depth[node.id] = loop_depth
            next_depth = loop_depth + 1 if node.type in loop_types else loop_depth
            for child in reversed(node.children):
                stack.append((child, next_depth))

    def nodes(self, *node_types: str) -> list[tree_sitter.Node]:
        if len(node_types) == 1:
            return self.by_type.get(node_types[0], [])
        out: list[tree_sitter.Node] = []
        for nt in node_types:
            out.extend(self.by_type.get(nt, []))
        return out

    def enclosing_loop_count(self, node: tree_sitter.Node) -> int:
        return self.by_node_id_depth.get(node.id, 0)
