"""Markdown and CSV reports.

Tracks are always reported separately; accuracy is never pooled across
tracks. Every accuracy figure carries its ``n`` and two 95 % intervals.

Accuracy = correct / scored, where *scored* excludes answers waiting for human
grading and calls that failed. Unparseable answers stay in *scored*: they are
not correct, but they are counted in their own column rather than as wrong.
"""

from __future__ import annotations

import csv
import io
import json
import statistics
from collections import Counter
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

from eie_eval.schema.item import Track
from eie_eval.schema.result import Outcome, ResultRecord, read_results
from eie_eval.stats.intervals import clopper_pearson, wilson

TRACK_NAMES = {
    Track.CBSE: "CBSE",
    Track.JEE_MAIN: "JEE Main",
    Track.JEE_ADVANCED: "JEE Advanced",
    Track.NEET: "NEET",
}

CSV_COLUMNS = [
    "track", "group_by", "group", "n", "scored", "correct", "partial", "incorrect",
    "unparseable", "unattempted", "needs_human", "errors", "accuracy",
    "wilson_low", "wilson_high", "cp_low", "cp_high", "flags",
]  # fmt: skip


class ReportError(ValueError):
    """The run folder cannot be reported on."""


@dataclass(frozen=True)
class GroupStats:
    track: Track
    group_by: str
    group: str
    counts: Counter[Outcome]
    small_sample_threshold: int

    @property
    def n(self) -> int:
        return sum(self.counts.values())

    @property
    def scored(self) -> int:
        return self.n - self.counts[Outcome.NEEDS_HUMAN] - self.counts[Outcome.ERROR]

    @property
    def correct(self) -> int:
        return self.counts[Outcome.CORRECT]

    @property
    def flags(self) -> list[str]:
        flags = []
        if self.scored == 0:
            flags.append("no scored items")
        elif self.scored < self.small_sample_threshold:
            flags.append(f"small sample (n<{self.small_sample_threshold}, PROPOSED rule)")
        return flags

    def row(self) -> dict[str, str]:
        w = wilson(self.correct, self.scored)
        cp = clopper_pearson(self.correct, self.scored)
        accuracy = self.correct / self.scored if self.scored else None
        return {
            "track": str(self.track),
            "group_by": self.group_by,
            "group": self.group,
            "n": str(self.n),
            "scored": str(self.scored),
            "correct": str(self.correct),
            "partial": str(self.counts[Outcome.PARTIAL]),
            "incorrect": str(self.counts[Outcome.INCORRECT]),
            "unparseable": str(self.counts[Outcome.UNPARSEABLE]),
            "unattempted": str(self.counts[Outcome.UNATTEMPTED]),
            "needs_human": str(self.counts[Outcome.NEEDS_HUMAN]),
            "errors": str(self.counts[Outcome.ERROR]),
            "accuracy": "" if accuracy is None else f"{accuracy:.4f}",
            "wilson_low": f"{w.lower:.4f}",
            "wilson_high": f"{w.upper:.4f}",
            "cp_low": f"{cp.lower:.4f}",
            "cp_high": f"{cp.upper:.4f}",
            "flags": "; ".join(self.flags),
        }


def _groups(
    records: Sequence[ResultRecord], threshold: int
) -> Iterable[tuple[Track, list[GroupStats]]]:
    keys: list[tuple[str, Callable[[ResultRecord], str]]] = [
        ("subject", lambda r: r.subject),
        ("difficulty", lambda r: str(r.difficulty)),
        ("question_type", lambda r: str(r.question_type)),
    ]
    for track in Track:
        in_track = [r for r in records if r.track is track]
        if not in_track:
            continue
        groups = [
            GroupStats(track, "track", "all", Counter(r.outcome for r in in_track), threshold)
        ]
        for name, key in keys:
            for value in sorted({key(r) for r in in_track}):
                counts = Counter(r.outcome for r in in_track if key(r) == value)
                groups.append(GroupStats(track, name, value, counts, threshold))
        yield track, groups


def _percentile(values: list[float], q: float) -> float:
    ordered = sorted(values)
    index = max(0, min(len(ordered) - 1, round(q * (len(ordered) - 1))))
    return ordered[index]


def build_report(
    manifest: dict[str, object],
    records: Sequence[ResultRecord],
    status: dict[str, object] | None = None,
) -> tuple[str, str]:
    """Return (markdown, csv) for a run. ``status`` is the run's status.json, if any."""
    config = manifest["config"]
    assert isinstance(config, dict)
    threshold = int(config.get("small_sample_threshold", 30))
    provider = manifest["provider"]
    assert isinstance(provider, dict)
    inputs = manifest["inputs"]
    assert isinstance(inputs, dict)
    cost_kind = str(manifest["cost_kind"])

    lines = [
        f"# Evaluation report: {manifest['run_name']}",
        "",
        f"- Run hash: `{manifest['run_hash']}`",
        f"- Provider: {provider['name']} / {provider['model']} ({provider['kind']})",
        f"- Harness {manifest['harness_version']}, prompt v{manifest['prompt_version']}, "
        f"scoring v{manifest['scoring_version']}",
        f"- Items: {inputs['items']['count']} from `{inputs['items']['path']}`"
        + (" (SYNTHETIC test items, not exam content)" if inputs["items"]["synthetic"] else ""),
        f"- Results: {len(records)} items",
    ]
    if status is not None:
        lines.append(
            f"- Run status: {status['status']} "
            f"({status['items_done']} of {status['items_total']} items done)"
        )
        if status["status"] != "complete":
            lines.append("- **Run not complete: the figures cover finished items only.**")
    if inputs["marking"]["synthetic"]:
        lines.append("- Marks use SYNTHETIC marking schemes, not real exam schemes.")
    if cost_kind == "simulated":
        lines.append("- Costs are SIMULATED from mock prices. No money was spent.")
    elif cost_kind == "none":
        lines.append("- Replayed responses: no model was called and nothing was spent.")
    lines += [
        "",
        "Tracks are reported separately; accuracy is never pooled across tracks. "
        "Accuracy = correct / scored (scored excludes human-graded items and failed calls). "
        "Intervals are 95 % Wilson and Clopper–Pearson.",
    ]

    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=CSV_COLUMNS, lineterminator="\n")
    writer.writeheader()
    header = (
        "| Group | n | Scored | Correct | Partial | Incorrect | Unparseable | No answer "
        "| Human | Errors | Accuracy | Wilson 95 % | Clopper–Pearson 95 % | Flags |"
    )
    for track, groups in _groups(records, threshold):
        in_track = [r for r in records if r.track is track]
        lines += ["", f"## {TRACK_NAMES[track]}", "", header, "|" + "---|" * 14]
        for group in groups:
            row = group.row()
            writer.writerow(row)
            label = "All items" if group.group_by == "track" else f"{group.group_by}: {group.group}"
            lines.append(
                f"| {label} | {row['n']} | {row['scored']} | {row['correct']} | {row['partial']} "
                f"| {row['incorrect']} | {row['unparseable']} | {row['unattempted']} "
                f"| {row['needs_human']} | {row['errors']} | {row['accuracy'] or '—'} "
                f"| {row['wilson_low']}–{row['wilson_high']} | {row['cp_low']}–{row['cp_high']} "
                f"| {row['flags']} |"
            )
        lines += _track_extras(in_track, cost_kind)
    return "\n".join(lines) + "\n", out.getvalue()


def _track_extras(records: Sequence[ResultRecord], cost_kind: str) -> list[str]:
    checks = Counter(
        (r.verifier.check, r.verifier.outcome) for r in records if r.verifier is not None
    )
    lines = ["", "Verifier v0:"]
    if checks:
        for (check, outcome), count in sorted(checks.items()):
            lines.append(f"- {check}: {outcome} {count}")
    else:
        lines.append("- no checkable answers")
    responses = [r.response for r in records if r.response is not None]
    usage = Counter[str]()
    for response in responses:
        for name, value in response.usage.model_dump().items():
            usage[name] += value
    cost = sum((r.cost.inr for r in records), Decimal(0))
    label = {"simulated": "simulated, nothing spent", "none": "replay, nothing spent"}.get(
        cost_kind, "real"
    )
    lines.append("")
    lines.append(
        "Tokens: "
        + ", ".join(f"{name.replace('_tokens', '')} {usage[name]}" for name in sorted(usage))
        if usage
        else "Tokens: none"
    )
    lines.append(f"Cost: ₹{cost} ({label})")
    totals = [r.timing.total_ms for r in responses]
    if totals:
        lines.append(
            f"Latency (total ms): median {statistics.median(totals):.1f}, "
            f"p95 {_percentile(totals, 0.95):.1f}"
            + (" (simulated)" if cost_kind == "simulated" else "")
        )
    return lines


def write_report(run_dir: Path) -> tuple[Path, Path]:
    manifest_path = run_dir / "manifest.json"
    if not manifest_path.is_file():
        raise ReportError(f"{run_dir} is not a run folder: no manifest.json")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    records = read_results(run_dir / "results.jsonl")
    status_path = run_dir / "status.json"
    status = json.loads(status_path.read_text(encoding="utf-8")) if status_path.is_file() else None
    markdown, table = build_report(manifest, records, status)
    md_path, csv_path = run_dir / "report.md", run_dir / "report.csv"
    md_path.write_text(markdown, encoding="utf-8")
    csv_path.write_text(table, encoding="utf-8")
    return md_path, csv_path
