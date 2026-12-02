"""``bench coverage``: count the items in the store against the blueprint.

Rules (plan §"Coverage and the 160-item pilot blueprint"):

* Each track has exactly its planned number of items and difficulty counts.
* Each subject × difficulty cell and each question-type count may be off its
  target by at most ``limits.tolerance``; every cell that is off is flagged.
* Only the question types the blueprint plans are used, each at least
  ``limits.min_per_type`` times, and descriptive items stay within their cap.
* At most ``max_per_chapter`` items per chapter and ``max_per_unit`` per unit.
* Chapters used outside the draw (after recorded swaps) are flagged.

Rejected and retired items are not counted. The report has counts and ids only.
"""

from __future__ import annotations

from collections import Counter

from eie_eval.bench.check import INACTIVE, Placed
from eie_eval.bench.findings import BenchReport, Finding, error, now_utc, warning
from eie_eval.schema.blueprint import Blueprint, TrackPlan
from eie_eval.schema.item import Difficulty, QuestionType
from eie_eval.schema.syllabus import MapSet


def coverage_report(blueprint: Blueprint, placed: list[Placed], maps: MapSet) -> BenchReport:
    counted = [
        p
        for p in placed
        if p.item.status not in INACTIVE
        and p.item.split is blueprint.split
        and p.item.benchmark_set is blueprint.benchmark_set
        and p.item.is_synthetic == blueprint.synthetic
    ]
    findings: list[Finding] = []
    cells: list[dict[str, object]] = []
    types: list[dict[str, object]] = []
    chapters: list[dict[str, object]] = []
    planned_tracks = {t.track for t in blueprint.tracks}
    for p in counted:
        if p.item.track not in planned_tracks:
            findings.append(error("coverage.track", p.item.id, f"{p.item.track} is not planned"))
    for plan in blueprint.tracks:
        items = [p for p in counted if p.item.track is plan.track]
        findings += _track(plan, items, blueprint, cells, types)
        findings += _chapters(plan, items, blueprint, maps, chapters)
    skills = Counter(f"{p.item.track}/{p.item.skill}" for p in counted)
    return BenchReport(
        kind="coverage",
        created_at=now_utc(),
        inputs={
            "blueprint": blueprint.blueprint_id,
            "blueprint status": blueprint.status,
            "split": str(blueprint.split),
            "set": str(blueprint.benchmark_set),
            "tolerance": blueprint.limits.tolerance,
        },
        counts={
            "items counted": len(counted),
            "by track": dict(sorted(Counter(str(p.item.track) for p in counted).items())),
            "by status": dict(sorted(Counter(str(p.item.status) for p in counted).items())),
            "skills (no quota)": dict(sorted(skills.items())),
        },
        findings=findings,
        tables={
            "Subject × difficulty cells": cells,
            "Question types": types,
            "Chapters and units": chapters,
        },
    )


def _off(code: str, where: str, label: str, got: int, want: int, tolerance: int) -> list[Finding]:
    if got == want:
        return []
    if abs(got - want) > tolerance:
        return [error(code, where, f"{label}: {got} items, target {want} (tolerance {tolerance})")]
    return [warning(code, where, f"{label}: {got} items, target {want} (within tolerance)")]


def _track(
    plan: TrackPlan,
    items: list[Placed],
    blueprint: Blueprint,
    cells: list[dict[str, object]],
    types: list[dict[str, object]],
) -> list[Finding]:
    track, tol, out = str(plan.track), blueprint.limits.tolerance, []
    out += _off("coverage.total", track, "track total", len(items), plan.items, 0)
    by_level = Counter(p.item.difficulty for p in items)
    for level in Difficulty:
        want = getattr(plan.difficulty, level.value)
        out += _off("coverage.difficulty", track, f"{level} total", by_level[level], want, 0)
    subjects = {s.subject: s for s in plan.subjects}
    for p in items:
        if p.item.subject not in subjects:
            out.append(
                error("coverage.subject", p.item.id, f"subject {p.item.subject} not planned")
            )
    for subject in plan.subjects:
        for level in Difficulty:
            got = sum(
                1 for p in items if p.item.subject == subject.subject and p.item.difficulty is level
            )
            want = getattr(subject.difficulty, level.value)
            out += _off("coverage.cell", track, f"{subject.subject} {level}", got, want, tol)
            cells.append(
                {
                    "track": track,
                    "subject": subject.subject,
                    "difficulty": str(level),
                    "target": want,
                    "items": got,
                }
            )
    by_type = Counter(p.item.question_type for p in items)
    cap = blueprint.limits.max_descriptive.get(plan.track)
    for qt in QuestionType:
        want = plan.question_types.get(qt, 0)
        got = by_type[qt]
        if want == 0 and got == 0:
            continue
        types.append({"track": track, "type": str(qt), "target": want, "items": got})
        if want == 0:
            out.append(error("coverage.type", track, f"{qt} is not in this track's pattern plan"))
            continue
        out += _off("coverage.type", track, str(qt), got, want, tol)
        if got < blueprint.limits.min_per_type:
            out.append(
                error(
                    "coverage.type_min",
                    track,
                    f"{qt}: {got} items, minimum {blueprint.limits.min_per_type}",
                )
            )
    if cap is not None and by_type[QuestionType.DESCRIPTIVE] > cap:
        out.append(
            error(
                "coverage.descriptive",
                track,
                f"{by_type[QuestionType.DESCRIPTIVE]} descriptive, cap {cap}",
            )
        )
    return out


def _chapters(
    plan: TrackPlan,
    items: list[Placed],
    blueprint: Blueprint,
    maps: MapSet,
    rows: list[dict[str, object]],
) -> list[Finding]:
    track, out = str(plan.track), []
    found = maps.maps.get(plan.map_id)
    if found is None:
        return [error("coverage.map", track, f"map {plan.map_id} is not loaded")]
    if maps.hashes.get(plan.map_id) != blueprint.maps.get(plan.map_id):
        out.append(
            warning("coverage.map_changed", track, f"map {plan.map_id} changed since the draw")
        )
    index = found.index()
    unplaced = [p.item.id for p in items if p.item.syllabus_ref is None]
    if unplaced:
        out.append(
            warning("coverage.unplaced", track, f"{len(unplaced)} items have no syllabus_ref")
        )
    placed = [p for p in items if p.item.syllabus_ref is not None]
    by_chapter = Counter(p.item.syllabus_ref.chapter for p in placed if p.item.syllabus_ref)
    by_unit = Counter(p.item.syllabus_ref.unit for p in placed if p.item.syllabus_ref)
    for chapter, n in sorted(by_chapter.items()):
        if n > blueprint.limits.max_per_chapter:
            out.append(error("coverage.chapter_cap", track, f"chapter {chapter}: {n} items"))
    for unit, n in sorted(by_unit.items()):
        if n > blueprint.limits.max_per_unit:
            out.append(error("coverage.unit_cap", track, f"unit {unit}: {n} items"))
    for subject in plan.subjects:
        planned = Counter(blueprint.planned_chapters(plan.track, subject.subject))
        used = Counter(
            p.item.syllabus_ref.chapter
            for p in placed
            if p.item.subject == subject.subject and p.item.syllabus_ref
        )
        for chapter in sorted(planned.keys() | used.keys()):
            place = index.chapters.get(chapter)
            rows.append(
                {
                    "track": track,
                    "subject": subject.subject,
                    "unit": place.unit.id if place else "",
                    "chapter": chapter,
                    "drawn": planned[chapter],
                    "items": used[chapter],
                }
            )
            if used[chapter] > planned[chapter]:
                out.append(
                    warning(
                        "coverage.off_draw",
                        track,
                        f"chapter {chapter}: {used[chapter]} items, {planned[chapter]} drawn; "
                        "a swap needs a written reason in the blueprint",
                    )
                )
    return out
