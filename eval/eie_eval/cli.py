"""Command line: ``python -m eie_eval <command>``.

Commands: validate-items, run, score, report, sample-size, compare, and the
EIE-Bench tools under ``bench`` (see ``eie_eval/bench/cli.py``).
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Literal

from eie_eval.bench.cli import BENCH_ERRORS, add_bench_parser
from eie_eval.config import ConfigError, load_config
from eie_eval.pricing import PricingError
from eie_eval.providers import UnknownProviderError
from eie_eval.report import TRACK_NAMES, ReportError, write_report
from eie_eval.runner import RunError, rescore, run
from eie_eval.schema.item import ItemValidationError, Track, load_item_set
from eie_eval.schema.result import Outcome, ResultsFileError, read_results
from eie_eval.scoring.marking import MarkingError
from eie_eval.stats.paired import mcnemar_exact, paired_bootstrap
from eie_eval.stats.sample_size import required_n, upper_bound

EXPECTED_ERRORS = (
    ConfigError,
    ItemValidationError,
    MarkingError,
    PricingError,
    ReportError,
    ResultsFileError,
    RunError,
    UnknownProviderError,
    *BENCH_ERRORS,
)


def _validate(args: argparse.Namespace) -> int:
    item_set = load_item_set(Path(args.path))
    by_track: dict[str, int] = {}
    for item in item_set.items:
        by_track[str(item.track)] = by_track.get(str(item.track), 0) + 1
    kind = "synthetic" if item_set.meta.synthetic else "benchmark"
    print(f"OK: {len(item_set.items)} {kind} items")
    for track, count in sorted(by_track.items()):
        print(f"  {track}: {count}")
    return 0


def _run(args: argparse.Namespace) -> int:
    summary = run(load_config(Path(args.config)), stop_after=args.stop_after)
    print(f"run {summary.run_hash[:12]}: {summary.status}")
    print(
        f"items {summary.items_done}/{summary.items_total}, calls this session {len(summary.calls)}"
    )
    print(f"spend ₹{summary.spent_inr} ({summary.cost_kind})")
    print(f"results in {summary.run_dir}")
    md_path, _ = write_report(summary.run_dir)
    print(f"report in {md_path}")
    return 0 if summary.status in ("complete", "interrupted") else 3


def _score(args: argparse.Namespace) -> int:
    path, records = rescore(load_config(Path(args.config)))
    print(f"re-scored {len(records)} results into {path}")
    return 0


def _report(args: argparse.Namespace) -> int:
    md_path, csv_path = write_report(Path(args.run_dir))
    print(f"wrote {md_path} and {csv_path}")
    return 0


def _sample_size(args: argparse.Namespace) -> int:
    sides: Literal["two", "upper"] = "two" if args.sides == "two" else "upper"
    label = "two-sided" if sides == "two" else "one-sided"
    print(
        f"Verified answers needed to show an error rate <= {args.target} "
        f"({args.confidence:.0%} {label}, Clopper–Pearson)"
    )
    print("| errors allowed | n needed | upper bound at n |")
    print("|---|---|---|")
    for errors in args.errors:
        n = required_n(errors, args.target, args.confidence, sides)
        bound = upper_bound(errors, n, args.confidence, sides)
        print(f"| {errors} | {n:,} | {bound:.6f} |")
    return 0


def _compare(args: argparse.Namespace) -> int:
    first = {r.item_id: r for r in read_results(Path(args.run_a) / "results.jsonl")}
    second = {r.item_id: r for r in read_results(Path(args.run_b) / "results.jsonl")}
    unscored = {Outcome.NEEDS_HUMAN, Outcome.ERROR}
    print(
        "| Track | Paired n | A correct | B correct | A-only | B-only | McNemar p "
        "| Accuracy difference A−B (95 % bootstrap) |"
    )
    print("|---|---|---|---|---|---|---|---|")
    for track in Track:
        ids = sorted(
            i
            for i in first.keys() & second.keys()
            if first[i].track is track
            and first[i].outcome not in unscored
            and second[i].outcome not in unscored
        )
        if not ids:
            continue
        a = [first[i].outcome is Outcome.CORRECT for i in ids]
        b = [second[i].outcome is Outcome.CORRECT for i in ids]
        test = mcnemar_exact(a, b)
        boot = paired_bootstrap([float(x) for x in a], [float(x) for x in b], seed=args.seed)
        print(
            f"| {TRACK_NAMES[track]} | {len(ids)} | {sum(a)} | {sum(b)} | {test.b} | {test.c} "
            f"| {test.p_value:.4f} | {boot.difference:+.4f} "
            f"({boot.lower:+.4f} to {boot.upper:+.4f}) |"
        )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="eie-eval", description="EIE offline evaluation harness")
    commands = parser.add_subparsers(dest="command", required=True)

    p = commands.add_parser("validate-items", help="check an item file against the schema")
    p.add_argument("path")
    p.set_defaults(handler=_validate)

    p = commands.add_parser("run", help="run (or resume) an evaluation and write its report")
    p.add_argument("config")
    p.add_argument("--stop-after", type=int, default=None, help="stop after N new items")
    p.set_defaults(handler=_run)

    p = commands.add_parser("score", help="re-score a run's saved responses")
    p.add_argument("config")
    p.set_defaults(handler=_score)

    p = commands.add_parser("report", help="write report.md and report.csv for a run")
    p.add_argument("run_dir")
    p.set_defaults(handler=_report)

    p = commands.add_parser("sample-size", help="items needed to show an error-rate target")
    p.add_argument("--target", type=float, default=0.005)
    p.add_argument("--errors", type=int, nargs="+", default=[0, 1, 2])
    p.add_argument("--confidence", type=float, default=0.95)
    p.add_argument("--sides", choices=["two", "one"], default="two")
    p.set_defaults(handler=_sample_size)

    p = commands.add_parser("compare", help="paired comparison of two runs, per track")
    p.add_argument("run_a")
    p.add_argument("run_b")
    p.add_argument("--seed", type=int, default=0)
    p.set_defaults(handler=_compare)

    add_bench_parser(commands)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        code: int = args.handler(args)
    except ItemValidationError as exc:
        print(f"invalid items ({len(exc.errors)} problems):", file=sys.stderr)
        for error in exc.errors:
            print(f"  {error}", file=sys.stderr)
        return 2
    except EXPECTED_ERRORS as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    return code
