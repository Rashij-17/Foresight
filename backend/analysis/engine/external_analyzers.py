"""Isolated static-analysis-only wrappers for Cppcheck and Clang Static Analyzer."""

import os
import re
import shutil
import subprocess
import tempfile
from typing import Callable

from analysis.models import EpistemicLayer, SubmissionMistake

from .types import FindingDraft

_UNSAFE_INCLUDE_RE = re.compile(
    r'^\s*#\s*include\s*"([^"]*(?:/|\\|\.\.)[^"]*)"',
    re.MULTILINE,
)

_CPPCHECK_LINE_RE = re.compile(r"^(\d+)::([a-zA-Z]+)::([^:]+)::(.+)$")
_CLANG_DIAG_RE = re.compile(r"solution\.cpp:(\d+):\d+:\s*(warning|error):\s*(.+)$")


def sanitize_for_cli_analyzer(source_code: str) -> str:
    """
    Neutralize relative/absolute local path #include directives before passing
    untrusted C++ text to CLI static analyzers, preserving 1:1 line numbering.
    """
    return _UNSAFE_INCLUDE_RE.sub(
        r"// [sanitized unsafe include path: \1]",
        source_code,
    )


def _map_external_category(message: str, rule_id: str) -> str:
    low = f"{rule_id} {message}".lower()
    if "uninit" in low:
        return "INITIALIZATION"
    if "out of bounds" in low or "arrayindex" in low or "buffer" in low:
        return "BOUNDARY_CONDITIONS"
    if "overflow" in low or "shift" in low:
        return "INTEGER_OVERFLOW"
    if "return" in low:
        return "IMPLEMENTATION_ERROR"
    if "leak" in low or "null" in low or "dangling" in low:
        return "MEMORY_MANAGEMENT"
    if "passedbyvalue" in low or "performance" in low:
        return "COMPLEXITY"
    return "IMPLEMENTATION_ERROR"


def run_cppcheck(
    source_code: str,
    *,
    timeout_seconds: int = 5,
    which_fn: Callable[[str], str | None] = shutil.which,
    run_fn: Callable = subprocess.run,
) -> tuple[list[FindingDraft], bool, str | None]:
    """
    Run cppcheck in an isolated temp directory if installed on PATH.
    Returns (findings, executed_flag, optional_warning).
    """
    binary = which_fn("cppcheck")
    if not binary:
        return [], False, "cppcheck not installed on host; skipped CLI pass."

    safe_code = sanitize_for_cli_analyzer(source_code)
    findings: list[FindingDraft] = []

    with tempfile.TemporaryDirectory(prefix="foresight_cppcheck_") as tmpdir:
        cpp_path = os.path.join(tmpdir, "solution.cpp")
        with open(cpp_path, "w", encoding="utf-8") as fh:
            fh.write(safe_code)

        cmd = [
            binary,
            "--enable=warning,performance,portability",
            "--std=c++17",
            "--template={line}::{severity}::{id}::{message}",
            "--quiet",
            cpp_path,
        ]
        try:
            proc = run_fn(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout_seconds,
                shell=False,
                cwd=tmpdir,
            )
        except subprocess.TimeoutExpired:
            return [], True, f"cppcheck timed out after {timeout_seconds}s."
        except OSError as exc:
            return [], False, f"cppcheck execution failed safely: {exc}"

    output = (proc.stderr or "") + "\n" + (proc.stdout or "")
    for raw_line in output.splitlines()[:100]:
        match = _CPPCHECK_LINE_RE.match(raw_line.strip())
        if not match:
            continue
        line_no = int(match.group(1))
        severity = match.group(2).lower()
        rule_id = match.group(3).strip()
        message = match.group(4).strip()
        cat_code = _map_external_category(message, rule_id)
        layer = (
            EpistemicLayer.OPTIMIZATION_OPPORTUNITY
            if severity == "performance"
            else EpistemicLayer.STATIC_FINDING
        )
        findings.append(
            FindingDraft(
                category_code=cat_code,
                epistemic_layer=layer,
                source_tool=SubmissionMistake.SourceTool.CPPCHECK,
                rule_code=f"CPPCHECK_{rule_id.upper()}",
                confidence=0.88 if severity in {"error", "warning"} else 0.72,
                evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                start_line=line_no,
                end_line=line_no,
                evidence_payload={"severity": severity, "raw_rule": rule_id},
                explanation=message,
                corrective_action="Review the flagged C++ line reported by Cppcheck.",
            )
        )

    return findings, True, None


def run_clang_sa(
    source_code: str,
    *,
    timeout_seconds: int = 5,
    which_fn: Callable[[str], str | None] = shutil.which,
    run_fn: Callable = subprocess.run,
) -> tuple[list[FindingDraft], bool, str | None]:
    """
    Run Clang Static Analyzer (--analyze -fsyntax-only) in an isolated temp directory
    without linking or executing user code.
    """
    binary = which_fn("clang++") or which_fn("clang")
    if not binary:
        return [], False, "clang/clang++ not installed on host; skipped Clang SA pass."

    safe_code = sanitize_for_cli_analyzer(source_code)
    findings: list[FindingDraft] = []

    with tempfile.TemporaryDirectory(prefix="foresight_clang_") as tmpdir:
        cpp_path = os.path.join(tmpdir, "solution.cpp")
        with open(cpp_path, "w", encoding="utf-8") as fh:
            fh.write(safe_code)

        cmd = [
            binary,
            "--analyze",
            "-Xanalyzer",
            "-analyzer-output=text",
            "-fsyntax-only",
            "-std=c++17",
            cpp_path,
        ]
        try:
            proc = run_fn(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout_seconds,
                shell=False,
                cwd=tmpdir,
            )
        except subprocess.TimeoutExpired:
            return [], True, f"Clang Static Analyzer timed out after {timeout_seconds}s."
        except OSError as exc:
            return [], False, f"Clang Static Analyzer execution failed safely: {exc}"

    output = (proc.stderr or "") + "\n" + (proc.stdout or "")
    for raw_line in output.splitlines()[:100]:
        match = _CLANG_DIAG_RE.search(raw_line.strip())
        if not match:
            continue
        line_no = int(match.group(1))
        severity = match.group(2).lower()
        message = match.group(3).strip()
        if "note:" in message.lower():
            continue
        cat_code = _map_external_category(message, "clang")
        findings.append(
            FindingDraft(
                category_code=cat_code,
                epistemic_layer=EpistemicLayer.STATIC_FINDING,
                source_tool=SubmissionMistake.SourceTool.CLANG_SA,
                rule_code="CLANG_SA_DIAGNOSTIC",
                confidence=0.90 if severity == "error" else 0.82,
                evidence_level=SubmissionMistake.EvidenceLevel.HIGH,
                start_line=line_no,
                end_line=line_no,
                evidence_payload={"severity": severity},
                explanation=message,
                corrective_action="Inspect the static diagnostic highlighted by Clang Static Analyzer.",
            )
        )

    return findings, True, None
