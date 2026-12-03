"""Sanitized bench reports.

Every report the bench tools write is meant to be shared by the owner outside
the private store, so it carries only ids, codes, counts and file names that
the tools compose themselves. No report field is ever filled from item text,
answers, solutions or register contents.
"""

from __future__ import annotations

import datetime as dt
import json
from dataclasses import asdict, dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any


class Level(StrEnum):
    ERROR = "error"
    WARNING = "warning"


@dataclass(frozen=True)
class Finding:
    level: Level
    code: str  # a short code such as "policy.language"
    where: str  # an item id, or a file path relative to the store
    message: str  # composed by the tool from ids and codes only


def error(code: str, where: str, message: str) -> Finding:
    return Finding(Level.ERROR, code, where, message)


def warning(code: str, where: str, message: str) -> Finding:
    return Finding(Level.WARNING, code, where, message)


@dataclass
class BenchReport:
    kind: str  # "check", "coverage", "dedupe", "compare", "freeze", "splits"
    created_at: str
    inputs: dict[str, Any] = field(default_factory=dict)
    counts: dict[str, Any] = field(default_factory=dict)
    findings: list[Finding] = field(default_factory=list)
    tables: dict[str, list[dict[str, Any]]] = field(default_factory=dict)

    @property
    def errors(self) -> list[Finding]:
        return [f for f in self.findings if f.level is Level.ERROR]

    @property
    def warnings(self) -> list[Finding]:
        return [f for f in self.findings if f.level is Level.WARNING]

    @property
    def ok(self) -> bool:
        return not self.errors

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": self.kind,
            "created_at": self.created_at,
            "ok": self.ok,
            "inputs": self.inputs,
            "counts": self.counts,
            "findings": [asdict(f) for f in self.findings],
            "tables": self.tables,
        }

    def to_markdown(self) -> str:
        lines = [
            f"# EIE-Bench {self.kind} report",
            "",
            f"Created {self.created_at}. Result: "
            f"**{'no errors' if self.ok else f'{len(self.errors)} errors'}**, "
            f"{len(self.warnings)} warnings.",
            "",
            "This report holds ids, codes and counts only, never item text.",
            "",
        ]
        if self.inputs:
            lines += ["## Inputs", "", "| Input | Value |", "|---|---|"]
            lines += [f"| {k} | {_cell(v)} |" for k, v in self.inputs.items()]
            lines.append("")
        if self.counts:
            lines += ["## Counts", "", "| Count | Value |", "|---|---|"]
            lines += [f"| {k} | {_cell(v)} |" for k, v in _flatten(self.counts)]
            lines.append("")
        for name, rows in self.tables.items():
            lines += [f"## {name}", ""]
            if not rows:
                lines += ["(none)", ""]
                continue
            headers = list(rows[0])
            lines.append("| " + " | ".join(headers) + " |")
            lines.append("|" + "---|" * len(headers))
            lines += ["| " + " | ".join(_cell(r.get(h)) for h in headers) + " |" for r in rows]
            lines.append("")
        lines += ["## Findings", ""]
        if not self.findings:
            lines.append("(none)")
        else:
            lines += ["| Level | Code | Where | Message |", "|---|---|---|---|"]
            lines += [
                f"| {f.level} | {f.code} | {_cell(f.where)} | {_cell(f.message)} |"
                for f in self.findings
            ]
        return "\n".join(lines) + "\n"


def _cell(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, float):
        return f"{value:.3f}"
    if isinstance(value, list | tuple):
        return ", ".join(str(v) for v in value)
    if isinstance(value, dict):
        return ", ".join(f"{k}: {v}" for k, v in value.items())
    return str(value).replace("|", "\\|").replace("\n", " ")


def _flatten(data: dict[str, Any], prefix: str = "") -> list[tuple[str, Any]]:
    out: list[tuple[str, Any]] = []
    for key, value in data.items():
        name = f"{prefix}{key}"
        if (
            isinstance(value, dict)
            and value
            and all(not isinstance(v, dict) for v in value.values())
        ):
            out.append((name, value))
        elif isinstance(value, dict):
            out += _flatten(value, f"{name}.")
        else:
            out.append((name, value))
    return out


def now_utc() -> str:
    return dt.datetime.now(dt.UTC).replace(microsecond=0).isoformat()


def write_report(
    report: BenchReport, directory: Path, stem: str | None = None
) -> tuple[Path, Path]:
    """Write ``<stem>.json`` and ``<stem>.md`` into ``directory``, never over an
    earlier report (a second report in the same second gets ``-2``, ``-3``, …)."""
    directory.mkdir(parents=True, exist_ok=True)
    stamp = report.created_at.replace(":", "").replace("+0000", "Z").replace("+00:00", "Z")
    base = stem or f"{report.kind}-{stamp}"
    json_path, md_path, n = directory / f"{base}.json", directory / f"{base}.md", 1
    while json_path.exists() or md_path.exists():
        n += 1
        json_path, md_path = directory / f"{base}-{n}.json", directory / f"{base}-{n}.md"
    json_path.write_text(json.dumps(report.to_dict(), indent=2, sort_keys=False) + "\n", "utf-8")
    md_path.write_text(report.to_markdown(), encoding="utf-8")
    return json_path, md_path
