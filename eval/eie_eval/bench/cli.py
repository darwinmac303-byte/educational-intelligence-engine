"""``python -m eie_eval bench <command>``: the EIE-Bench authoring and review tools.

Every command that reads the private store refuses a path inside this
repository. Reports go to the store's ``reports/`` folder unless ``--out`` is
given, and hold ids, codes and counts only.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import yaml

from eie_eval.bench.check import check_store, collect, duplicate_findings, find_duplicates
from eie_eval.bench.coverage import coverage_report
from eie_eval.bench.draw import build_blueprint
from eie_eval.bench.findings import BenchReport, error, now_utc, write_report
from eie_eval.bench.freeze import freeze
from eie_eval.bench.policy import DEFAULT_POLICY, BenchPolicy, PolicyError, load_policy
from eie_eval.bench.review import ReviewError, compare, load_forms, make_packet
from eie_eval.bench.rewrite import update_items
from eie_eval.bench.splits import assign_splits, write_splits
from eie_eval.bench.store import Store, StoreError, init_store, load_store
from eie_eval.bench.textnorm import content_hash
from eie_eval.hashing import sha256_file
from eie_eval.schema.blueprint import BlueprintError, load_blueprint, load_spec
from eie_eval.schema.item import ItemStatus, ReviewRole
from eie_eval.schema.rights import RegisterError
from eie_eval.schema.syllabus import MapError, MapSet, load_map, load_maps

EVAL_DIR = Path(__file__).resolve().parents[2]
REAL_MAPS = EVAL_DIR / "syllabus"
SYNTHETIC_MAPS = EVAL_DIR / "fixtures" / "synthetic-syllabus"
HASHABLE = frozenset({ItemStatus.DRAFT, ItemStatus.SUBMITTED})

BENCH_ERRORS = (
    BlueprintError,
    MapError,
    PolicyError,
    RegisterError,
    ReviewError,
    StoreError,
)


def _maps(args: argparse.Namespace, store: Store | None = None) -> MapSet:
    if args.maps:
        return load_maps(Path(args.maps))
    synthetic = store is not None and store.config.synthetic
    return load_maps(SYNTHETIC_MAPS if synthetic else REAL_MAPS)


def _policy(args: argparse.Namespace) -> BenchPolicy:
    return load_policy(Path(args.policy) if args.policy else DEFAULT_POLICY)


def _finish(report: BenchReport, store: Store | None, args: argparse.Namespace) -> int:
    out = Path(args.out) if getattr(args, "out", None) else None
    if out is None and store is not None:
        out = store.root / "reports"
    if out is not None:
        json_path, md_path = write_report(report, out)
        print(f"report: {md_path} and {json_path.name}")
    print(
        f"{report.kind}: {len(report.errors)} errors, {len(report.warnings)} warnings"
        + "".join(f"\n  {f.level}: {f.code} {f.where}: {f.message}" for f in report.findings[:40])
    )
    if len(report.findings) > 40:
        print(f"  ... and {len(report.findings) - 40} more in the report")
    return 0 if report.ok else 1


def _init_store(args: argparse.Namespace) -> int:
    config = init_store(Path(args.path), args.benchmark_version, synthetic=args.synthetic)
    kind = "synthetic (dry-run)" if config.synthetic else "private"
    print(f"created a {kind} item store at {Path(args.path).resolve()}")
    print(f"canary: {config.canary}")
    return 0


def _check(args: argparse.Namespace) -> int:
    store = load_store(Path(args.store))
    return _finish(check_store(store, _policy(args), _maps(args, store)), store, args)


def _coverage(args: argparse.Namespace) -> int:
    store = load_store(Path(args.store))
    placed, findings = collect(store)
    report = coverage_report(load_blueprint(Path(args.blueprint)), placed, _maps(args, store))
    report.findings = findings + report.findings
    return _finish(report, store, args)


def _dedupe(args: argparse.Namespace) -> int:
    store = load_store(Path(args.store))
    placed, findings = collect(store)
    threshold = (
        args.threshold if args.threshold is not None else _policy(args).near_duplicate_threshold
    )
    pairs = find_duplicates(placed, threshold)
    report = BenchReport(
        kind="dedupe",
        created_at=now_utc(),
        inputs={"threshold": threshold},
        counts={"items": len(placed), "pairs": len(pairs)},
        findings=findings + duplicate_findings(placed, pairs),
        tables={
            "Pairs": [
                {"item": p.first, "other": p.second, "similarity": p.similarity, "exact": p.exact}
                for p in pairs
            ]
        },
    )
    return _finish(report, store, args)


def _draw(args: argparse.Namespace) -> int:
    spec_path = Path(args.spec)
    spec = load_spec(spec_path)
    maps = (
        load_maps(Path(args.maps))
        if args.maps
        else load_maps(SYNTHETIC_MAPS if spec.synthetic else REAL_MAPS)
    )
    out = Path(args.out)
    if out.exists() and load_blueprint(out).status == "approved":
        raise BlueprintError([f"{out} is approved; an approved blueprint is never redrawn"])
    pending: list[str] = []
    if args.tracks:
        wanted = set(args.tracks.split(","))
        unknown = wanted - {str(t.track) for t in spec.tracks}
        if unknown:
            raise BlueprintError([f"tracks not in the spec: {', '.join(sorted(unknown))}"])
        pending = [str(t.track) for t in spec.tracks if str(t.track) not in wanted]
        spec = spec.model_copy(
            update={"tracks": tuple(t for t in spec.tracks if str(t.track) in wanted)}
        )
    blueprint = build_blueprint(spec, spec_path, maps)
    if pending:
        # Each track's draw is seeded by (seed, track, subject), so drawing the other
        # tracks later leaves these tracks' draws unchanged.
        note = f"Partial draw: not yet drawn for {', '.join(pending)}."
        blueprint = blueprint.model_copy(update={"notes": (note, *blueprint.notes)})
    header = (
        "# Generated by `python -m eie_eval bench draw-chapters`; do not edit by hand.\n"
        "# Record any chapter swap under `swaps` with its reason.\n"
    )
    data = blueprint.model_dump(mode="json")
    out.write_text(header + yaml.safe_dump(data, sort_keys=False, width=100), encoding="utf-8")
    for track in blueprint.tracks:
        types = ", ".join(f"{k} {v}" for k, v in track.question_types.items())
        d = track.difficulty
        print(f"{track.track}: {track.items} items, {d.easy}/{d.medium}/{d.hard}; {types}")
    print(f"wrote {out}")
    return 0


def _splits(args: argparse.Namespace) -> int:
    store = load_store(Path(args.store))
    placed, findings = collect(store)
    assigned, report = assign_splits(placed, _policy(args))
    report.findings = findings + report.findings
    if args.write and report.ok:
        print(f"changed {write_splits(store.root, placed, assigned)} items")
    return _finish(report, store, args)


def _hash(args: argparse.Namespace) -> int:
    store = load_store(Path(args.store))
    placed, findings = collect(store)
    report = BenchReport(kind="hash", created_at=now_utc(), findings=findings)
    changes: dict[str, dict[str, dict[str, object]]] = {}
    for p in placed:
        new = content_hash(p.item)
        if p.item.contamination.content_hash == new:
            continue
        if p.item.status not in HASHABLE:
            report.findings.append(
                error(
                    "hash.locked", p.item.id, f"a {p.item.status} item changed; make a new version"
                )
            )
            continue
        contamination = p.item.contamination.model_dump(mode="json", exclude_none=True)
        contamination["content_hash"] = new
        changes.setdefault(p.file, {})[p.item.id] = {"contamination": contamination}
    report.counts = {"items to hash": sum(len(c) for c in changes.values())}
    if args.write and report.ok:
        for rel, item_changes in changes.items():
            update_items(store.root / rel, item_changes)
        print(f"hashed {report.counts['items to hash']} items")
    return _finish(report, store, args)


def _packet(args: argparse.Namespace) -> int:
    store = load_store(Path(args.store))
    placed, findings = collect(store)
    if findings:
        raise ReviewError("the store has file errors; run `bench check` first")
    paths = make_packet(
        store.root, placed, args.reviewer, args.items.split(","), ReviewRole(args.role)
    )
    for kind, path in paths.items():
        print(f"{kind}: {store.rel(path)}")
    return 0


def _compare(args: argparse.Namespace) -> int:
    store = load_store(Path(args.store))
    placed, findings = collect(store)
    forms, form_findings = load_forms(store.root / "reviews" / "forms")
    _, report = compare(placed, forms)
    report.findings = findings + form_findings + report.findings
    return _finish(report, store, args)


def _freeze(args: argparse.Namespace) -> int:
    store = load_store(Path(args.store))
    placed, findings = collect(store)
    forms, form_findings = load_forms(store.root / "reviews" / "forms")
    results, compared = compare(placed, forms)
    report, manifest = freeze(store.root, placed, results, write=args.write)
    report.findings = findings + form_findings + compared.errors + report.findings
    if manifest is not None:
        print(f"manifest: {store.rel(manifest)} (sign it by filling in signed_by and signed_on)")
    return _finish(report, store, args)


def _validate_map(args: argparse.Namespace) -> int:
    for name in args.paths:
        found = load_map(Path(name))
        units = [u for s in found.subjects for u in s.units]
        chapters = [c for u in units for c in u.chapters]
        print(
            f"OK: {found.map_id} ({found.track}, {found.exam_cycle}, {found.status}): "
            f"{len(found.subjects)} subjects, {len(units)} units, {len(chapters)} chapters, "
            f"{sum(len(c.topics) for c in chapters)} topics, {len(found.patterns)} patterns, "
            f"{len(found.marking)} marking schemes, {len(found.sources)} sources"
        )
    return 0


def _hash_source(args: argparse.Namespace) -> int:
    print("| File | Bytes | SHA-256 |")
    print("|---|---|---|")
    for name in args.paths:
        path = Path(name)
        print(f"| {path.name} | {path.stat().st_size} | {sha256_file(path)} |")
    return 0


def add_bench_parser(commands: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    bench = commands.add_parser("bench", help="EIE-Bench authoring and review tools")
    sub = bench.add_subparsers(dest="bench_command", required=True)

    def store_command(name: str, help_text: str, handler: object) -> argparse.ArgumentParser:
        p = sub.add_parser(name, help=help_text)
        p.add_argument("store", help="the private item store (never inside this repository)")
        p.add_argument("--out", help="report folder (default: the store's reports/)")
        p.add_argument("--policy", help="benchmark policy file")
        p.add_argument("--maps", help="syllabus map folder")
        p.set_defaults(handler=handler)
        return p

    p = sub.add_parser("init-store", help="create an empty private item store with a canary")
    p.add_argument("path")
    p.add_argument("--benchmark-version", default="EIE-Bench v1.0-pilot")
    p.add_argument("--synthetic", action="store_true", help="a dry-run store for synthetic items")
    p.set_defaults(handler=_init_store)

    store_command("check", "check every item after a batch", _check)
    p = store_command("coverage", "count items against the blueprint", _coverage)
    p.add_argument("--blueprint", required=True)
    p = store_command("dedupe", "list exact and near-duplicate pairs", _dedupe)
    p.add_argument("--threshold", type=float, default=None)
    p = store_command("assign-splits", "set each family's split from its folder", _splits)
    p.add_argument("--write", action="store_true", help="update the item files")
    p = store_command("hash", "compute content hashes for draft and submitted items", _hash)
    p.add_argument("--write", action="store_true", help="update the item files")
    p = store_command("packet", "write a blind review packet, key sheet and form", _packet)
    p.add_argument("--reviewer", required=True)
    p.add_argument("--items", required=True, help="comma-separated item ids")
    p.add_argument("--role", choices=[r.value for r in ReviewRole], default="reviewer")
    store_command("compare", "score blind answers against the keys", _compare)
    p = store_command("freeze", "freeze reviewed items and write a manifest", _freeze)
    p.add_argument("--write", action="store_true", help="update the files (otherwise a dry run)")

    p = sub.add_parser("draw-chapters", help="generate a blueprint from a spec and the maps")
    p.add_argument("spec")
    p.add_argument("--out", required=True)
    p.add_argument("--maps", help="syllabus map folder")
    p.add_argument("--tracks", help="comma-separated tracks to draw now (default: every track)")
    p.set_defaults(handler=_draw)

    p = sub.add_parser("validate-map", help="check syllabus map files")
    p.add_argument("paths", nargs="+")
    p.set_defaults(handler=_validate_map)

    p = sub.add_parser("hash-source", help="SHA-256 and size of official source documents")
    p.add_argument("paths", nargs="+")
    p.set_defaults(handler=_hash_source)
