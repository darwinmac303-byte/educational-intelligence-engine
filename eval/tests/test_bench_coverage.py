from __future__ import annotations

import copy
from typing import Any

import pytest

from eie_eval.bench.check import Placed
from eie_eval.bench.coverage import coverage_report
from eie_eval.bench.findings import BenchReport
from eie_eval.schema.blueprint import Blueprint
from eie_eval.schema.item import Item
from eie_eval.schema.syllabus import MapSet, load_maps
from tests.bench_helpers import SYNTHETIC_MAPS, finish, store_item

MAPS = load_maps(SYNTHETIC_MAPS)
UNIT = {"syn-physics-c1": "u1", "syn-physics-c2": "u1", "syn-physics-c3": "u1"}


def blueprint(**changes: Any) -> Blueprint:
    data: dict[str, Any] = {
        "blueprint_id": "coverage-test",
        "benchmark_version": "synthetic",
        "benchmark_set": "A",
        "split": "dev",
        "synthetic": True,
        "status": "proposed",
        "seed": 1,
        "limits": {
            "max_per_chapter": 1,
            "max_per_unit": 2,
            "min_per_type": 1,
            "tolerance": 1,
            "max_descriptive": {"jee_main": 1},
        },
        "spec_sha256": "0" * 64,
        "maps": {"syn-jee_main": MAPS.hashes["syn-jee_main"]},
        "tracks": [
            {
                "track": "jee_main",
                "map_id": "syn-jee_main",
                "items": 3,
                "difficulty": {"easy": 1, "medium": 1, "hard": 1},
                "subjects": [
                    {
                        "subject": "physics",
                        "items": 3,
                        "difficulty": {"easy": 1, "medium": 1, "hard": 1},
                        "chapters": ["syn-physics-c1", "syn-physics-c2", "syn-physics-c4"],
                    }
                ],
                "question_types": {"mcq_single": 3},
            }
        ],
    }
    data.update(changes)
    return Blueprint.model_validate(data)


def place(n: int, difficulty: str, chapter: str, **changes: Any) -> Placed:
    unit = f"syn-physics-{UNIT.get(chapter, 'u2')}"
    item = store_item(
        n,
        synthetic=True,
        difficulty=difficulty,
        syllabus_ref={"unit": unit, "chapter": chapter, "topics": [f"{chapter}-t1"]},
    )
    item = copy.deepcopy(item)
    for key, value in changes.items():
        item[key] = value
    return Placed(Item.model_validate(finish(item)), "items/jee_main/f.yaml", "items")


def clean() -> list[Placed]:
    return [
        place(1, "easy", "syn-physics-c1"),
        place(2, "medium", "syn-physics-c2"),
        place(3, "hard", "syn-physics-c4"),
    ]


def run(placed: list[Placed], plan: Blueprint | None = None, maps: MapSet = MAPS) -> BenchReport:
    return coverage_report(plan or blueprint(), placed, maps)


def codes(report: BenchReport, level: str = "error") -> set[str]:
    return {f.code for f in report.findings if f.level == level}


def test_a_matching_store_is_clean() -> None:
    report = run(clean())
    assert report.ok
    assert report.findings == []
    assert report.counts["items counted"] == 3
    assert len(report.tables["Subject × difficulty cells"]) == 3
    assert {r["chapter"] for r in report.tables["Chapters and units"]} == {
        "syn-physics-c1",
        "syn-physics-c2",
        "syn-physics-c4",
    }


def test_inactive_and_other_items_are_not_counted() -> None:
    extra = [
        place(4, "easy", "syn-physics-c5", status="rejected"),
        place(5, "easy", "syn-physics-c5", split="train"),
        place(6, "easy", "syn-physics-c5", benchmark_set="B"),
    ]
    assert run(clean() + extra).findings == []


def test_totals_cells_and_tolerance() -> None:
    placed = clean()
    placed[2] = place(3, "medium", "syn-physics-c4")
    report = run(placed)
    assert "coverage.difficulty" in codes(report)  # track totals are exact
    assert "coverage.cell" in codes(report, "warning")  # cells within tolerance warn
    assert "coverage.total" in codes(run(placed[:2]))


def test_question_types() -> None:
    multi = place(3, "hard", "syn-physics-c4", question_type="mcq_multi")
    report = run([*clean()[:2], multi])
    assert "coverage.type" in codes(report)  # not in the plan
    plan = blueprint()
    data = plan.model_dump(mode="json")
    data["tracks"][0]["question_types"] = {"mcq_single": 2, "mcq_multi": 1}
    data["limits"]["min_per_type"] = 2
    data["limits"]["tolerance"] = 2
    report = run(clean(), Blueprint.model_validate(data))
    assert "coverage.type_min" in codes(report)


def test_descriptive_cap() -> None:
    descriptive = {
        "question_type": "descriptive",
        "options": [],
        "answer": {
            "reference_text": "points",
            "marking_points": [{"point": "states the idea", "marks": 1}],
        },
    }
    placed = [
        place(1, "easy", "syn-physics-c1", **descriptive),
        place(2, "medium", "syn-physics-c2", **descriptive),
        place(3, "hard", "syn-physics-c4"),
    ]
    assert "coverage.descriptive" in codes(run(placed))


def test_chapter_and_unit_caps_and_off_draw() -> None:
    placed = [
        place(1, "easy", "syn-physics-c1"),
        place(2, "medium", "syn-physics-c1"),
        place(3, "hard", "syn-physics-c2"),
    ]
    report = run(placed)
    assert {"coverage.chapter_cap", "coverage.unit_cap"} <= codes(report)
    assert "coverage.off_draw" in codes(report, "warning")


def test_track_and_subject_not_planned() -> None:
    neet = Placed(
        Item.model_validate(
            store_item(
                4,
                synthetic=True,
                track="neet",
                syllabus_ref={"map_id": "syn-neet"},
            )
        ),
        "items/neet/f.yaml",
        "items",
    )
    chemistry = place(
        5,
        "easy",
        "syn-physics-c1",
        subject="chemistry",
        syllabus_ref={
            "map_id": "syn-jee_main",
            "unit": "syn-chemistry-u1",
            "chapter": "syn-chemistry-c1",
            "topics": [],
        },
    )
    report = run([*clean(), neet, chemistry])
    assert {"coverage.track", "coverage.subject"} <= codes(report)


def test_map_changes_and_missing_maps() -> None:
    changed = MapSet(MAPS.maps, {**MAPS.hashes, "syn-jee_main": "f" * 64})
    assert "coverage.map_changed" in codes(run(clean(), maps=changed), "warning")
    assert "coverage.map" in codes(run(clean(), maps=MapSet({}, {})))


def test_unplaced_drafts_are_flagged() -> None:
    draft = place(3, "hard", "syn-physics-c4", status="draft", syllabus_ref=None)
    report = run([*clean()[:2], draft])
    assert "coverage.unplaced" in codes(report, "warning")


@pytest.mark.parametrize("level", ["error", "warning"])
def test_report_has_no_item_text(level: str) -> None:
    report = run([place(1, "easy", "syn-physics-c1"), place(2, "easy", "syn-physics-c1")])
    assert "QQ-UNIQUE" not in report.to_markdown()
    assert all("QQ-UNIQUE" not in f.message for f in report.findings if f.level == level)
