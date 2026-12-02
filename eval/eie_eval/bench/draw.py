"""``bench draw-chapters``: turn a blueprint spec and the syllabus maps into a blueprint.

Everything here is deterministic: the same spec, maps and seed give the same
blueprint byte for byte.

* Difficulty: each subject's items are split by the spec's shares with a
  controlled rounding, so every subject and the track total both match the
  shares as closely as whole numbers allow (13 items at 30/40/30 → 4/5/4).
* Question types: only the types the track's official pattern uses, in about
  the official proportions (weighted by each subject's share of the items),
  with every type used at least ``min_per_type`` times and the descriptive cap.
* Chapters: a seeded, weighted draw from each subject's chapters in the map,
  at most ``max_per_chapter`` per chapter and ``max_per_unit`` per unit.
"""

from __future__ import annotations

import math
import random
from collections import Counter
from pathlib import Path

from eie_eval.hashing import sha256_file, stable_int
from eie_eval.schema.blueprint import (
    Blueprint,
    BlueprintError,
    BlueprintSpec,
    DifficultyCounts,
    DifficultyShares,
    Limits,
    SubjectPlan,
    TrackPlan,
    TrackSpec,
)
from eie_eval.schema.item import QuestionType, Track
from eie_eval.schema.syllabus import MapSet, SyllabusMap

LEVELS = ("easy", "medium", "hard")


def largest_remainder(total: int, weights: list[float]) -> list[int]:
    """Split ``total`` in proportion to ``weights``; ties go to the earlier entry."""
    whole = sum(weights)
    if total < 0 or whole <= 0:
        raise BlueprintError(["cannot split a negative total or over zero weights"])
    quotas = [total * w / whole for w in weights]
    counts = [math.floor(q) for q in quotas]
    order = sorted(range(len(weights)), key=lambda i: (-(quotas[i] - counts[i]), i))
    for i in order[: total - sum(counts)]:
        counts[i] += 1
    return counts


def split_difficulty(subjects: dict[str, int], shares: DifficultyShares) -> dict[str, list[int]]:
    """Per-subject easy/medium/hard counts whose rows and columns both round correctly."""
    weights = [shares.easy, shares.medium, shares.hard]
    track_total = sum(subjects.values())
    column_targets = largest_remainder(track_total, weights)
    quotas = {s: [n * w for w in weights] for s, n in subjects.items()}
    counts = {s: [math.floor(q) for q in row] for s, row in quotas.items()}
    row_left = {s: n - sum(counts[s]) for s, n in subjects.items()}
    col_left = [column_targets[j] - sum(counts[s][j] for s in subjects) for j in range(3)]
    cells = sorted(
        ((s, j) for s in subjects for j in range(3)),
        key=lambda c: (
            -(quotas[c[0]][c[1]] - counts[c[0]][c[1]]),
            list(subjects).index(c[0]),
            c[1],
        ),
    )
    for s, j in cells:
        if row_left[s] > 0 and col_left[j] > 0:
            counts[s][j] += 1
            row_left[s] -= 1
            col_left[j] -= 1
    if any(row_left.values()) or any(col_left):
        raise BlueprintError(["could not round the difficulty counts; adjust the subject counts"])
    return counts


def type_weights(found: SyllabusMap, spec: TrackSpec) -> dict[QuestionType, float]:
    """Official question-type proportions, weighted by each subject's share of the items."""
    weights: dict[QuestionType, float] = {}
    for subject, n in spec.subjects.items():
        entries = [
            p
            for p in found.patterns
            if p.count_in_paper and (not p.subjects or subject in p.subjects)
        ]
        paper = sum(p.count_in_paper or 0 for p in entries)
        for p in entries:
            share = (p.count_in_paper or 0) / paper * n / spec.items
            weights[p.question_type] = weights.get(p.question_type, 0.0) + share
    return weights


def allocate_types(
    items: int, weights: dict[QuestionType, float], limits: Limits, track: Track
) -> dict[QuestionType, int]:
    """At least ``min_per_type`` each, then one at a time to the type furthest below
    its official proportion, never above the descriptive cap."""
    cap = limits.max_descriptive.get(track)
    types = [t for t in QuestionType if weights.get(t, 0) > 0]
    if cap == 0:
        types = [t for t in types if t is not QuestionType.DESCRIPTIVE]
    if not types:
        raise BlueprintError([f"{track}: the map's patterns give no question-type counts"])
    if len(types) * limits.min_per_type > items:
        raise BlueprintError(
            [f"{track}: {len(types)} types × {limits.min_per_type} is more than {items} items"]
        )
    if cap is not None and QuestionType.DESCRIPTIVE in types and cap < limits.min_per_type:
        raise BlueprintError([f"{track}: the descriptive cap is below the per-type minimum"])
    whole = sum(weights[t] for t in types)
    target = {t: items * weights[t] / whole for t in types}
    counts = dict.fromkeys(types, limits.min_per_type)
    for _ in range(items - sum(counts.values())):
        open_types = [
            t
            for t in types
            if not (t is QuestionType.DESCRIPTIVE and cap is not None and counts[t] >= cap)
        ]
        if not open_types:
            raise BlueprintError([f"{track}: the caps leave too few question types"])
        best = max(open_types, key=lambda t: (target[t] - counts[t], -types.index(t)))
        counts[best] += 1
    return counts


def draw_chapters(
    found: SyllabusMap, track_spec: TrackSpec, subject: str, n: int, limits: Limits, seed: int
) -> list[str]:
    index = found.index()
    places = [
        p
        for p in index.subject_chapters(subject)
        if not track_spec.class_levels or p.unit.class_level in track_spec.class_levels
    ]
    if not places:
        raise BlueprintError([f"{track_spec.track}: no chapters for subject {subject!r}"])
    # Seeded draw, not security: the seed is recorded in the blueprint.
    rng = random.Random(stable_int(seed, track_spec.track, subject))  # noqa: S311
    per_chapter: Counter[str] = Counter()
    per_unit: Counter[str] = Counter()
    drawn = []
    for _ in range(n):
        eligible = [
            p
            for p in places
            if per_chapter[p.chapter.id] < limits.max_per_chapter
            and per_unit[p.unit.id] < limits.max_per_unit
        ]
        if not eligible:
            raise BlueprintError(
                [f"{track_spec.track} {subject}: the chapter and unit limits allow fewer than {n}"]
            )
        pick = rng.choices(eligible, weights=[p.chapter.weight or 1.0 for p in eligible])[0]
        per_chapter[pick.chapter.id] += 1
        per_unit[pick.unit.id] += 1
        drawn.append(pick.chapter.id)
    return sorted(drawn)


def plan_track(spec: BlueprintSpec, track_spec: TrackSpec, found: SyllabusMap) -> TrackPlan:
    if found.track is not track_spec.track:
        raise BlueprintError([f"map {found.map_id} is for {found.track}, not {track_spec.track}"])
    if found.synthetic != spec.synthetic:
        raise BlueprintError([f"map {found.map_id}: synthetic flag differs from the spec"])
    known = {s.id for s in found.subjects}
    missing = [s for s in track_spec.subjects if s not in known]
    if missing:
        raise BlueprintError([f"{track_spec.track}: subjects not in the map: {', '.join(missing)}"])
    difficulty = split_difficulty(track_spec.subjects, spec.difficulty_shares)
    subjects = tuple(
        SubjectPlan(
            subject=subject,
            items=n,
            difficulty=DifficultyCounts(**dict(zip(LEVELS, difficulty[subject], strict=True))),
            chapters=tuple(draw_chapters(found, track_spec, subject, n, spec.limits, spec.seed)),
        )
        for subject, n in track_spec.subjects.items()
    )
    totals = [sum(difficulty[s][j] for s in track_spec.subjects) for j in range(3)]
    types = allocate_types(
        track_spec.items, type_weights(found, track_spec), spec.limits, track_spec.track
    )
    return TrackPlan(
        track=track_spec.track,
        map_id=found.map_id,
        items=track_spec.items,
        difficulty=DifficultyCounts(**dict(zip(LEVELS, totals, strict=True))),
        subjects=subjects,
        question_types=types,
    )


def build_blueprint(spec: BlueprintSpec, spec_path: Path, maps: MapSet) -> Blueprint:
    errors: list[str] = []
    tracks: list[TrackPlan] = []
    for track_spec in spec.tracks:
        found = maps.maps.get(track_spec.map_id)
        if found is None:
            errors.append(f"{track_spec.track}: map {track_spec.map_id} is not loaded")
            continue
        try:
            tracks.append(plan_track(spec, track_spec, found))
        except BlueprintError as exc:
            errors.extend(exc.errors)
    if errors:
        raise BlueprintError(errors)
    used = {t.map_id for t in tracks}
    return Blueprint(
        blueprint_id=spec.blueprint_id,
        benchmark_version=spec.benchmark_version,
        benchmark_set=spec.benchmark_set,
        split=spec.split,
        synthetic=spec.synthetic,
        status="proposed",
        seed=spec.seed,
        limits=spec.limits,
        spec_sha256=sha256_file(spec_path),
        maps={m: maps.hashes[m] for m in sorted(used)},
        tracks=tuple(tracks),
        notes=spec.notes,
    )
