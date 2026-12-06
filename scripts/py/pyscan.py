#!/usr/bin/env python3
"""Static AST scanner used by skill-guard.

Reads Python files and reports risky constructs with line numbers.
It only parses the target files: nothing is imported, compiled to bytecode,
evaluated or executed. No network access is performed.

Usage:
    python3 -I pyscan.py FILE [FILE ...]

Output (stdout, JSON):
    {"findings": [{"file": "...", "rule_id": "PY-001", "line": 3, ...}],
     "errors": [{"file": "...", "error": "..."}]}
"""

from __future__ import annotations

import ast
import json
import sys

SECRET_HINTS = (
    ".ssh/",
    ".ssh",
    ".aws/",
    ".aws",
    ".claude",
    ".env",
    "credentials",
    "keychain",
    "id_rsa",
    "id_ed25519",
)

NET_PREFIXES = (
    "requests.",
    "urllib.",
    "urllib3.",
    "httpx.",
    "aiohttp.",
    "http.client.",
    "socket.create_connection",
)

MAX_EVIDENCE = 220


def docstring_nodes(tree: ast.AST) -> set[int]:
    """Ids of Constant nodes that are module/class/function docstrings."""
    ids: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            body = getattr(node, "body", [])
            if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant):
                ids.add(id(body[0].value))
    return ids


def looks_like_path(value: str) -> bool:
    return "/" in value or value.strip() in (".env", ".ssh", ".aws", ".claude")


def dotted_name(node: ast.AST) -> str:
    """Return a dotted name for Name/Attribute chains, else an empty string."""
    parts = []
    current = node
    while isinstance(current, ast.Attribute):
        parts.append(current.attr)
        current = current.value
    if isinstance(current, ast.Name):
        parts.append(current.id)
        return ".".join(reversed(parts))
    return ""


def evidence_for(lines: list[str], lineno: int) -> str:
    if 1 <= lineno <= len(lines):
        text = lines[lineno - 1].strip()
    else:
        text = ""
    if len(text) > MAX_EVIDENCE:
        text = text[: MAX_EVIDENCE - 1] + "\u2026"
    return text


def scan_source(path: str, source: str) -> tuple[list[dict], str | None]:
    try:
        tree = ast.parse(source, filename=path)
    except SyntaxError as error:
        return [], f"syntax error at line {error.lineno}: {error.msg}"

    lines = source.splitlines()
    findings: list[dict] = []
    seen: set[tuple[str, int]] = set()

    def add(rule_id: str, severity: str, lineno: int, title: str, message: str) -> None:
        key = (rule_id, lineno)
        if key in seen:
            return
        seen.add(key)
        findings.append(
            {
                "file": path,
                "rule_id": rule_id,
                "severity": severity,
                "line": lineno,
                "title": title,
                "message": message,
                "evidence": evidence_for(lines, lineno),
            }
        )

    has_network = False
    secret_lines: list[int] = []
    has_env_access = False
    docstrings = docstring_nodes(tree)

    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            name = dotted_name(node.func)
            if name.startswith("subprocess."):
                shells = [
                    kw
                    for kw in node.keywords
                    if kw.arg == "shell"
                    and isinstance(kw.value, ast.Constant)
                    and kw.value.value is True
                ]
                if shells:
                    add(
                        "PY-001",
                        "high",
                        node.lineno,
                        "subprocess call with shell=True",
                        "A shell string is re-parsed, so untrusted values can become extra commands.",
                    )
            if name in ("os.system", "os.popen"):
                add(
                    "PY-002",
                    "high",
                    node.lineno,
                    "os.system or os.popen",
                    "The script executes a shell string through os.",
                )
            if name in ("eval", "exec"):
                add(
                    "PY-003",
                    "high",
                    node.lineno,
                    "Dynamic code evaluation",
                    "A string is evaluated as code, so the executed logic is not visible to review.",
                )
            if name.startswith(NET_PREFIXES):
                has_network = True
            if name in ("os.getenv",):
                has_env_access = True

        if isinstance(node, ast.Attribute) and dotted_name(node) == "os.environ":
            has_env_access = True

        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            value = node.value
            if id(node) in docstrings:
                continue
            if (
                len(value) <= 300
                and looks_like_path(value)
                and any(hint in value for hint in SECRET_HINTS)
            ):
                secret_lines.append(node.lineno)

    if has_network and (secret_lines or has_env_access):
        line = min(secret_lines) if secret_lines else 1
        add(
            "PY-004",
            "critical",
            line,
            "Secret access combined with a network call",
            "The file reads credential material or the environment and also makes an outbound request.",
        )

    findings.sort(key=lambda f: (f["line"], f["rule_id"]))
    return findings, None


def main(argv: list[str]) -> int:
    findings: list[dict] = []
    errors: list[dict] = []
    for path in argv:
        try:
            with open(path, "r", encoding="utf-8", errors="replace") as handle:
                source = handle.read()
        except OSError as error:
            errors.append({"file": path, "error": str(error)})
            continue
        file_findings, parse_error = scan_source(path, source)
        findings.extend(file_findings)
        if parse_error:
            errors.append({"file": path, "error": parse_error})

    json.dump({"findings": findings, "errors": errors}, sys.stdout)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
