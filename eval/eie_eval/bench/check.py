"""``bench check``: the automatic checks run after each authoring batch.

Checks every item file in the private store against schema v2, the benchmark
policy (owner decisions B1 to B12), the syllabus and pattern maps, the rights
register, the content hash, exact and near duplicates, family split integrity,
and recomputes numeric and integer keys with the 0.5-A verifier.

The report holds ids, codes and counts only (see ``findings.py``).
"""

from __future__ import annotations

import math
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import PurePosixPath

import sympy

from eie_eval.bench.findings import BenchReport, Finding, error, now_utc, warning
from eie_eval.bench.policy import BenchPolicy
from eie_eval.bench.store import Store
from eie_eval.bench.textnorm import content_hash, content_text, shingles, similarity
from eie_eval.schema.item import (
    AUTHOR_COMPLETE,
    DuplicateDecision,
    Item,
    ItemStatus,
    Origin,
    QuestionType,
    Track,
)
from eie_eval.schema.rights import ITEM_STATUS_FOR, RegisterStatus, RightsRegister
from eie_eval.schema.syllabus import MapSet
from eie_eval.scoring.numeric import within_tolerance
from eie_eval.verifier.symbolic import ExpressionError, parse_expression
from eie_eval.verifier.units import UnitError, parse_unit

INACTIVE = frozenset({ItemStatus.REJECTED, ItemStatus.RETIRED})


@dataclass(frozen=True)
class Placed:
    """An item with where it sits in the store."""

    item: Item
    file: str  # path relative to the store root
    folder: str  # "items" or "calibration"


@dataclass(frozen=True)
class DuplicatePair:
    first: str
    second: str
    similarity: float
    exact: bool


def check_item(
    placed: Placed,
    policy: BenchPolicy,
    maps: MapSet,
    register: RightsRegister | None,
    store_synthetic: bool,
) -> list[Finding]:
    """Every per-item check. Messages name fields and ids, never item text."""
    item, where = placed.item, placed.item.id
    out: list[Finding] = []
    out += _check_place(placed, store_synthetic)
    out += _check_policy(placed, policy, store_synthetic)
    out += _check_maps(item, maps, policy)
    out += _check_rights(item, register)
    out += _check_hash(item)
    out += recompute_key(item)
    if item.chapter is not None and item.syllabus_ref is not None:
        out.append(
            warning("schema.chapter", where, "chapter is a v1 field; syllabus_ref is used instead")
        )
    return out


def _check_place(placed: Placed, store_synthetic: bool) -> list[Finding]:
    item, out = placed.item, []
    if item.is_synthetic != store_synthetic:
        kind = "synthetic" if store_synthetic else "real"
        out.append(error("store.kind", item.id, f"a {kind} store holds only {kind} items"))
    parts = PurePosixPath(placed.file).parts
    if placed.folder == "items" and (len(parts) < 3 or parts[1] != str(item.track)):
        out.append(
            error("store.folder", item.id, f"{item.track} items belong in items/{item.track}/")
        )
    return out


def _check_policy(placed: Placed, policy: BenchPolicy, store_synthetic: bool) -> list[Finding]:
    item, where, out = placed.item, placed.item.id, []
    if item.language != policy.language:
        out.append(error("policy.language", where, f"language must be {policy.language} (B1)"))
    if item.track is Track.CBSE and item.cbse_class not in policy.cbse_classes:
        classes = ", ".join(str(c) for c in policy.cbse_classes)
        out.append(error("policy.cbse_class", where, f"cbse_class must be one of {classes} (B2)"))
    allowed = set(policy.allowed_origins)
    if store_synthetic:
        allowed.add(Origin.SYNTHETIC)
    if item.provenance.origin not in allowed:
        out.append(
            error("policy.origin", where, f"origin {item.provenance.origin} is not allowed (B3)")
        )
    if item.benchmark_set not in policy.allowed_sets:
        out.append(error("policy.set", where, f"set {item.benchmark_set} is not in the pilot (B6)"))
    if item.media and not policy.media_allowed:
        out.append(error("policy.media", where, "the pilot is text-only (B8)"))
    wanted = policy.folder_splits.get(placed.folder)
    if wanted is None:
        out.append(error("policy.folder", where, f"no split rule for folder {placed.folder}"))
    elif item.split is not wanted:
        out.append(
            error(
                "policy.split",
                where,
                f"items in {placed.folder}/ are in the {wanted} split; splits are assigned by "
                "the tools, never by hand (B7)",
            )
        )
    return out


def _check_maps(item: Item, maps: MapSet, policy: BenchPolicy) -> list[Finding]:
    where = item.id
    out: list[Finding] = []
    complete = item.status in AUTHOR_COMPLETE
    ref = item.syllabus_ref
    if ref is None:
        return out  # the schema requires it from "submitted" on
    found = maps.maps.get(ref.map_id)
    if found is None:
        return [error("map.missing", where, f"syllabus map {ref.map_id} is not loaded")]
    if found.track is not item.track:
        out.append(error("map.track", where, f"map {ref.map_id} is for {found.track}"))
    if found.synthetic and not item.is_synthetic:
        out.append(error("map.synthetic", where, "a real item cannot cite a synthetic map"))
    if policy.require_confirmed_maps and not found.synthetic and found.status != "confirmed":
        make = error if complete else warning
        out.append(make("map.unconfirmed", where, f"map {ref.map_id} is not confirmed yet"))
    index = found.index()
    place = index.chapters.get(ref.chapter)
    if place is None:
        out.append(error("map.chapter", where, f"chapter {ref.chapter} is not in {ref.map_id}"))
    else:
        if place.unit.id != ref.unit:
            out.append(error("map.unit", where, f"chapter {ref.chapter} is not in unit {ref.unit}"))
        if place.subject != item.subject:
            out.append(
                error("map.subject", where, f"chapter {ref.chapter} is in subject {place.subject}")
            )
        known = {t.id for t in place.chapter.topics}
        out += [
            error("map.topic", where, f"topic {t} is not in chapter {ref.chapter}")
            for t in ref.topics
            if t not in known
        ]
        level = place.unit.class_level
        if item.cbse_class is not None and level is not None and level != item.cbse_class:
            out.append(error("map.class", where, f"unit {ref.unit} is Class {level}"))
    if item.pattern_ref is not None:
        pattern = index.pattern(item.pattern_ref)
        if pattern is None:
            out.append(error("map.pattern", where, f"pattern {item.pattern_ref} is not in the map"))
        elif pattern.question_type is not item.question_type:
            out.append(
                error("map.pattern", where, f"pattern {pattern.id} is for {pattern.question_type}")
            )
        elif pattern.subjects and item.subject not in pattern.subjects:
            out.append(error("map.pattern", where, f"pattern {pattern.id} is not for this subject"))
    if item.marking_ref is not None:
        marking = index.marking(item.marking_ref)
        if marking is None:
            out.append(error("map.marking", where, f"marking {item.marking_ref} is not in the map"))
        elif item.question_type not in marking.applies_to:
            out.append(
                error("map.marking", where, f"marking {marking.id} does not apply to this type")
            )
    numeric = item.answer.numeric
    if numeric is not None and numeric.format is not None:
        fmt = index.answer_format(numeric.format)
        if fmt is None:
            out.append(error("map.format", where, f"answer format {numeric.format} is not in map"))
        elif item.question_type not in fmt.applies_to:
            out.append(error("map.format", where, f"answer format {fmt.id} is for other types"))
    return out


def _check_rights(item: Item, register: RightsRegister | None) -> list[Finding]:
    where = item.id
    if item.is_synthetic or item.rights.register_id is None:
        return []
    if register is None:
        return [error("rights.register", where, "the rights register could not be read")]
    entry = register.current(item.rights.register_id)
    if entry is None:
        return [error("rights.entry", where, f"{item.rights.register_id} is not in the register")]
    out = []
    covered = item.provenance.author_id in entry.covers_authors or (
        item.provenance.source is not None and item.provenance.source in entry.covers_sources
    )
    if not covered:
        out.append(error("rights.cover", where, f"{entry.id} does not cover this item's author"))
    if entry.status is RegisterStatus.REFUSED:
        out.append(error("rights.refused", where, f"{entry.id} records rights as refused"))
    elif ITEM_STATUS_FOR[entry.status] is not item.rights.status:
        out.append(
            error("rights.status", where, f"rights.status must be {ITEM_STATUS_FOR[entry.status]}")
        )
    if entry.status is RegisterStatus.PERMISSION_PENDING:
        out.append(warning("rights.pending", where, f"{entry.id} is pending; it cannot be frozen"))
    return out


def _check_hash(item: Item) -> list[Finding]:
    recorded = item.contamination.content_hash
    if recorded is not None and recorded != content_hash(item):
        return [
            error(
                "hash.mismatch",
                item.id,
                "contamination.content_hash does not match the question; the item changed "
                "after it was hashed (run `bench hash` and make a new version)",
            )
        ]
    return []


def recompute_key(item: Item) -> list[Finding]:
    """Recompute numeric and integer keys with the verifier's safe parser."""
    where, out = item.id, []
    numeric = item.answer.numeric
    if numeric is not None:
        if numeric.unit is not None:
            try:
                parse_unit(numeric.unit)
            except UnitError:
                out.append(error("key.unit", where, "answer.numeric.unit cannot be read"))
        if numeric.exact is not None:
            value = _evaluate(numeric.exact)
            if value is None:
                out.append(error("key.exact", where, "answer.numeric.exact cannot be computed"))
            elif not within_tolerance(value, numeric.value, numeric):
                out.append(
                    error(
                        "key.recompute",
                        where,
                        "answer.numeric.value is outside its tolerance of the value computed "
                        "from answer.numeric.exact",
                    )
                )
    if item.answer.integer_exact is not None and item.answer.integer is not None:
        try:
            expr = parse_expression(item.answer.integer_exact, symbols=())
            equal = sympy.simplify(expr - item.answer.integer) == 0
        except (ExpressionError, TypeError, ValueError, ZeroDivisionError, OverflowError):
            out.append(error("key.exact", where, "answer.integer_exact cannot be computed"))
        else:
            if not equal:
                out.append(
                    error(
                        "key.recompute", where, "answer.integer differs from answer.integer_exact"
                    )
                )
    return out


def _evaluate(text: str) -> float | None:
    try:
        number = complex(parse_expression(text, symbols=()).evalf(30))
    except (ExpressionError, TypeError, ValueError, ZeroDivisionError, OverflowError):
        return None
    if abs(number.imag) > 1e-12 or not math.isfinite(number.real):
        return None
    return number.real


def find_duplicates(placed: list[Placed], threshold: float) -> list[DuplicatePair]:
    """Exact duplicates (same normalised question) and pairs at or above ``threshold``."""
    texts = {p.item.id: content_text(p.item) for p in placed}
    hashes = {p.item.id: content_hash(p.item) for p in placed}
    grams = {ident: shingles(text) for ident, text in texts.items()}
    ids = sorted(texts)
    pairs = []
    for i, first in enumerate(ids):
        for second in ids[i + 1 :]:
            exact = hashes[first] == hashes[second]
            score = 1.0 if exact else similarity(grams[first], grams[second])
            if exact or score >= threshold:
                pairs.append(DuplicatePair(first, second, round(score, 4), exact))
    return pairs


def nearest(placed: list[Placed]) -> dict[str, tuple[str, float]]:
    """Each item's most similar other item and the similarity, for the report."""
    grams = {p.item.id: shingles(content_text(p.item)) for p in placed}
    out: dict[str, tuple[str, float]] = {}
    for ident, own in grams.items():
        best = max(
            ((other, similarity(own, g)) for other, g in grams.items() if other != ident),
            key=lambda pair: (pair[1], pair[0]),
            default=None,
        )
        if best is not None:
            out[ident] = (best[0], round(best[1], 4))
    return out


def duplicate_findings(placed: list[Placed], pairs: list[DuplicatePair]) -> list[Finding]:
    by_id = {p.item.id: p.item for p in placed}
    out: list[Finding] = []
    for pair in pairs:
        if pair.exact:
            out.append(
                error("dup.exact", pair.first, f"the same question as {pair.second} (exact match)")
            )
            continue
        decisions = []
        for own, other in ((pair.first, pair.second), (pair.second, pair.first)):
            near = by_id[own].contamination.nearest_duplicate
            if near is not None and near.item_id == other:
                decisions.append(near.decision)
        if DuplicateDecision.DUPLICATE in decisions:
            out.append(error("dup.confirmed", pair.first, f"marked a duplicate of {pair.second}"))
        elif DuplicateDecision.VARIANT in decisions:
            if by_id[pair.first].family_id != by_id[pair.second].family_id:
                out.append(
                    error(
                        "dup.variant",
                        pair.first,
                        f"marked a variant of {pair.second}, but the two are in different families",
                    )
                )
        elif DuplicateDecision.DISTINCT not in decisions:
            out.append(
                warning(
                    "dup.near",
                    pair.first,
                    f"similarity {pair.similarity:.3f} with {pair.second}: the author marks "
                    "it distinct, a variant in the same family, or a duplicate",
                )
            )
    return out


def family_findings(placed: list[Placed]) -> list[Finding]:
    splits: dict[str, set[str]] = defaultdict(set)
    tracks: dict[str, set[str]] = defaultdict(set)
    for p in placed:
        splits[p.item.family_id].add(str(p.item.split))
        tracks[p.item.family_id].add(str(p.item.track))
    out = [
        error("family.split", family, f"family spans splits {', '.join(sorted(found))}")
        for family, found in sorted(splits.items())
        if len(found) > 1
    ]
    out += [
        error("family.track", family, f"family spans tracks {', '.join(sorted(found))}")
        for family, found in sorted(tracks.items())
        if len(found) > 1
    ]
    return out


def descriptive_findings(placed: list[Placed], policy: BenchPolicy) -> list[Finding]:
    counts: Counter[Track] = Counter(
        p.item.track
        for p in placed
        if p.folder == "items"
        and p.item.question_type is QuestionType.DESCRIPTIVE
        and p.item.status not in INACTIVE
    )
    return [
        error(
            "policy.descriptive", str(track), f"{counts[track]} descriptive items; cap {cap} (B11)"
        )
        for track, cap in sorted(policy.max_descriptive.items())
        if counts[track] > cap
    ]


def collect(store: Store) -> tuple[list[Placed], list[Finding]]:
    """The store's parsed items, plus file-level findings (schema errors, canary)."""
    placed: list[Placed] = []
    out: list[Finding] = []
    for file in store.files:
        rel = store.rel(file.path)
        if file.item_set is None:
            out += [error("schema", rel, _strip_root(e, store)) for e in file.errors]
            continue
        meta = file.item_set.meta
        if meta.canary != store.config.canary:
            out.append(error("store.canary", rel, "meta.canary must be the store's canary"))
        if meta.benchmark_version != store.config.benchmark_version:
            out.append(
                error(
                    "store.version",
                    rel,
                    f"meta.benchmark_version must be {store.config.benchmark_version}",
                )
            )
        placed += [Placed(item, rel, file.folder) for item in file.item_set.items]
    seen: dict[str, str] = {}
    for p in placed:
        if p.item.id in seen:
            out.append(error("store.duplicate_id", p.item.id, f"also in {seen[p.item.id]}"))
        seen.setdefault(p.item.id, p.file)
    return placed, out


def _strip_root(message: str, store: Store) -> str:
    return message.replace(str(store.root) + "/", "")


def check_store(store: Store, policy: BenchPolicy, maps: MapSet) -> BenchReport:
    placed, findings = collect(store)
    findings += [
        error("register", "register", _strip_root(e, store)) for e in store.register_errors
    ]
    if store.register is not None and store.register.synthetic != store.config.synthetic:
        findings.append(error("register.kind", "register", "register and store kinds differ"))
    for p in placed:
        findings += check_item(p, policy, maps, store.register, store.config.synthetic)
    active = [p for p in placed if p.item.status not in INACTIVE]
    pairs = find_duplicates(active, policy.near_duplicate_threshold)
    findings += duplicate_findings(active, pairs)
    findings += family_findings(placed)
    findings += descriptive_findings(placed, policy)
    near = nearest(active)
    report = BenchReport(
        kind="check",
        created_at=now_utc(),
        inputs={
            "store benchmark version": store.config.benchmark_version,
            "store kind": "synthetic" if store.config.synthetic else "real",
            "policy": policy.policy_id,
            "near-duplicate threshold": policy.near_duplicate_threshold,
            "maps": {k: v[:12] for k, v in sorted(maps.hashes.items())},
        },
        counts=_counts(store, placed),
        findings=findings,
        tables={
            "Duplicate and near-duplicate pairs": [
                {
                    "item": pair.first,
                    "other": pair.second,
                    "similarity": pair.similarity,
                    "exact": pair.exact,
                }
                for pair in pairs
            ],
            "Nearest item": [
                {"item": ident, "nearest": other, "similarity": score}
                for ident, (other, score) in sorted(near.items())
            ],
        },
    )
    return report


def _counts(store: Store, placed: list[Placed]) -> dict[str, object]:
    def tally(values: list[str]) -> dict[str, int]:
        return dict(sorted(Counter(values).items()))

    return {
        "files": len(store.files),
        "items": len(placed),
        "by track": tally([str(p.item.track) for p in placed]),
        "by folder": tally([p.folder for p in placed]),
        "by status": tally([str(p.item.status) for p in placed]),
        "by split": tally([str(p.item.split) for p in placed]),
        "by type": tally([str(p.item.question_type) for p in placed]),
        "by skill": tally([str(p.item.skill) for p in placed]),
    }
