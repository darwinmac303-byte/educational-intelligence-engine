from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import pytest
import yaml

from eie_eval.bench.draw import (
    allocate_types,
    build_blueprint,
    draw_chapters,
    largest_remainder,
    split_difficulty,
    type_weights,
)
from eie_eval.schema.blueprint import (
    Blueprint,
    BlueprintError,
    BlueprintSpec,
    DifficultyShares,
    Limits,
    TrackSpec,
    load_blueprint,
    load_spec,
)
from eie_eval.schema.item import QuestionType, Track
from eie_eval.schema.syllabus import load_maps, parse_map
from tests.bench_helpers import BUILD_MAP, SYNTHETIC_MAPS
from tests.conftest import FIXTURES

SPEC_PATH = FIXTURES / "synthetic-blueprint.spec.yaml"
SHARES = DifficultyShares(easy=0.3, medium=0.4, hard=0.3)
LIMITS = Limits(max_per_chapter=2, max_per_unit=3, min_per_type=1, tolerance=1)


def spec_data(**changes: Any) -> dict[str, Any]:
    data: dict[str, Any] = yaml.safe_load(SPEC_PATH.read_text("utf-8"))
    data.update(changes)
    return data


def write_spec(tmp_path: Path, data: dict[str, Any]) -> Path:
    path = tmp_path / "spec.yaml"
    path.write_text(yaml.safe_dump(data), "utf-8")
    return path


@pytest.mark.parametrize(
    ("total", "expected"),
    [(13, [4, 5, 4]), (14, [4, 6, 4]), (10, [3, 4, 3]), (20, [6, 8, 6]), (40, [12, 16, 12])],
)
def test_largest_remainder(total: int, expected: list[int]) -> None:
    assert largest_remainder(total, [0.3, 0.4, 0.3]) == expected


def test_largest_remainder_ties_go_to_the_earlier_entry() -> None:
    assert largest_remainder(1, [1.0, 1.0]) == [1, 0]
    with pytest.raises(BlueprintError):
        largest_remainder(3, [0.0, 0.0])
    with pytest.raises(BlueprintError):
        largest_remainder(-1, [1.0])


def test_split_difficulty_rounds_rows_and_columns() -> None:
    subjects = {"physics": 13, "chemistry": 13, "mathematics": 14}
    counts = split_difficulty(subjects, SHARES)
    assert {s: sum(row) for s, row in counts.items()} == subjects
    assert [sum(counts[s][j] for s in subjects) for j in range(3)] == [12, 16, 12]
    for row in counts.values():
        assert max(row) - min(row) <= 2


def test_split_difficulty_for_the_neet_shape() -> None:
    counts = split_difficulty({"physics": 10, "chemistry": 10, "biology": 20}, SHARES)
    assert counts == {"physics": [3, 4, 3], "chemistry": [3, 4, 3], "biology": [6, 8, 6]}


def test_type_weights_follow_the_pattern_counts() -> None:
    found = parse_map(BUILD_MAP("jee_main"))
    spec = TrackSpec(track=Track.JEE_MAIN, map_id="syn-jee_main", items=3, subjects={"physics": 3})
    weights = type_weights(found, spec)
    assert weights[QuestionType.MCQ_SINGLE] == pytest.approx(6 / 15)
    assert sum(weights.values()) == pytest.approx(1)


def test_type_weights_respect_pattern_subjects() -> None:
    data = copy.deepcopy(BUILD_MAP("neet"))
    data["patterns"] = [
        {**data["patterns"][0], "subjects": ["biology"]},
        {**data["patterns"][1], "subjects": ["physics", "chemistry"]},
    ]
    spec = TrackSpec(
        track=Track.NEET, map_id="syn-neet", items=4, subjects={"physics": 2, "biology": 2}
    )
    weights = type_weights(parse_map(data), spec)
    assert weights == {QuestionType.MCQ_SINGLE: 0.5, QuestionType.MCQ_MULTI: 0.5}


def test_allocate_types_keeps_minimums_and_the_descriptive_cap() -> None:
    weights = {QuestionType.MCQ_SINGLE: 0.5, QuestionType.DESCRIPTIVE: 0.5}
    limits = LIMITS.model_copy(update={"max_descriptive": {Track.CBSE: 2}})
    counts = allocate_types(10, weights, limits, Track.CBSE)
    assert counts == {QuestionType.MCQ_SINGLE: 8, QuestionType.DESCRIPTIVE: 2}
    no_descriptive = LIMITS.model_copy(update={"max_descriptive": {Track.CBSE: 0}})
    assert allocate_types(4, weights, no_descriptive, Track.CBSE) == {QuestionType.MCQ_SINGLE: 4}


@pytest.mark.parametrize(
    ("items", "weights", "limits", "message"),
    [
        (4, {}, LIMITS, "no question-type counts"),
        (
            3,
            {QuestionType.MCQ_SINGLE: 1.0, QuestionType.NUMERIC: 1.0},
            LIMITS.model_copy(update={"min_per_type": 2}),
            "more than 3 items",
        ),
        (
            4,
            {QuestionType.MCQ_SINGLE: 1.0, QuestionType.DESCRIPTIVE: 1.0},
            LIMITS.model_copy(update={"min_per_type": 2, "max_descriptive": {Track.CBSE: 1}}),
            "below the per-type minimum",
        ),
        (
            3,
            {QuestionType.DESCRIPTIVE: 1.0},
            LIMITS.model_copy(update={"max_descriptive": {Track.CBSE: 1}}),
            "too few question types",
        ),
    ],
)
def test_allocate_types_errors(
    items: int, weights: dict[QuestionType, float], limits: Limits, message: str
) -> None:
    with pytest.raises(BlueprintError, match=message):
        allocate_types(items, weights, limits, Track.CBSE)


def test_draw_chapters_respects_caps_and_is_deterministic() -> None:
    found = parse_map(BUILD_MAP("jee_main"))
    spec = TrackSpec(track=Track.JEE_MAIN, map_id="syn-jee_main", items=6, subjects={"physics": 6})
    first = draw_chapters(found, spec, "physics", 6, LIMITS, seed=1)
    assert first == draw_chapters(found, spec, "physics", 6, LIMITS, seed=1)
    assert first == sorted(first)
    assert all(first.count(c) <= 2 for c in first)
    units = [c for c in first if c in {"syn-physics-c1", "syn-physics-c2", "syn-physics-c3"}]
    assert len(units) == 3  # max_per_unit 3 with two units forces 3 + 3
    with pytest.raises(BlueprintError, match="allow fewer than 7"):
        draw_chapters(found, spec, "physics", 7, LIMITS, seed=1)
    with pytest.raises(BlueprintError, match="no chapters"):
        draw_chapters(found, spec, "biology", 1, LIMITS, seed=1)


def test_draw_chapters_filters_class_levels() -> None:
    found = parse_map(BUILD_MAP("cbse"))
    spec = TrackSpec(
        track=Track.CBSE, map_id="syn-cbse", items=2, subjects={"physics": 2}, class_levels=(12,)
    )
    drawn = draw_chapters(found, spec, "physics", 2, LIMITS, seed=3)
    assert set(drawn) <= {"syn-physics-c4", "syn-physics-c5", "syn-physics-c6"}


def test_build_blueprint_from_the_synthetic_spec() -> None:
    spec = load_spec(SPEC_PATH)
    maps = load_maps(SYNTHETIC_MAPS)
    blueprint = build_blueprint(spec, SPEC_PATH, maps)
    assert blueprint.status == "proposed"
    assert blueprint.approval is None
    assert set(blueprint.maps) == {"syn-cbse", "syn-jee_main", "syn-jee_advanced", "syn-neet"}
    assert blueprint.maps == {m: maps.hashes[m] for m in blueprint.maps}
    advanced = blueprint.track(Track.JEE_ADVANCED)
    assert advanced is not None
    assert (advanced.difficulty.easy, advanced.difficulty.medium, advanced.difficulty.hard) == (
        4,
        5,
        4,
    )
    cbse = blueprint.track(Track.CBSE)
    assert cbse is not None
    assert cbse.question_types[QuestionType.DESCRIPTIVE] <= 2
    for plan in blueprint.tracks:
        assert sum(plan.question_types.values()) == plan.items
        assert all(n >= 1 for n in plan.question_types.values())
    again = build_blueprint(spec, SPEC_PATH, maps)
    assert again.model_dump() == blueprint.model_dump()


def test_build_blueprint_collects_errors(tmp_path: Path) -> None:
    maps = load_maps(SYNTHETIC_MAPS)
    data = spec_data()
    data["tracks"][0]["map_id"] = "syn-missing"
    data["tracks"][1]["map_id"] = "syn-neet"
    data["tracks"][3]["subjects"] = {"physics": 6, "zoology": 6}
    path = write_spec(tmp_path, data)
    with pytest.raises(BlueprintError) as caught:
        build_blueprint(load_spec(path), path, maps)
    text = "\n".join(caught.value.errors)
    assert "map syn-missing is not loaded" in text
    assert "is for neet, not jee_main" in text
    assert "subjects not in the map: zoology" in text


def test_build_blueprint_refuses_a_real_spec_on_synthetic_maps(tmp_path: Path) -> None:
    path = write_spec(tmp_path, spec_data(synthetic=False))
    with pytest.raises(BlueprintError, match="synthetic flag differs"):
        build_blueprint(load_spec(path), path, load_maps(SYNTHETIC_MAPS))


def test_spec_rules() -> None:
    base = spec_data()
    bad_sum = copy.deepcopy(base)
    bad_sum["tracks"][0]["items"] = 99
    duplicate = copy.deepcopy(base)
    duplicate["tracks"].append(duplicate["tracks"][0])
    zero = copy.deepcopy(base)
    zero["tracks"][0]["subjects"] = {"mathematics": 12, "physics": 0}
    shares = copy.deepcopy(base)
    shares["difficulty_shares"] = {"easy": 0.5, "medium": 0.5, "hard": 0.5}
    for data, message in [
        (bad_sum, "must add up to 99"),
        (duplicate, "each track appears once"),
        (zero, "at least one item"),
        (shares, "add up to 1"),
    ]:
        with pytest.raises(ValueError, match=message):
            BlueprintSpec.model_validate(data)


def blueprint_data() -> dict[str, Any]:
    blueprint = build_blueprint(load_spec(SPEC_PATH), SPEC_PATH, load_maps(SYNTHETIC_MAPS))
    data: dict[str, Any] = blueprint.model_dump(mode="json")
    return data


def test_blueprint_rules() -> None:
    data = blueprint_data()
    approved = {**data, "status": "approved"}
    with pytest.raises(ValueError, match="needs its approval"):
        Blueprint.model_validate(approved)
    approved["approval"] = {"approved_by": "owner", "approved_on": "2026-12-02"}
    assert Blueprint.model_validate(approved).status == "approved"
    plan = data["tracks"][1]
    for change, message in [
        ({"items": plan["items"] + 1}, "subject items must add up"),
        ({"question_types": {"mcq_single": 1}}, "question-type counts"),
        ({"difficulty": {"easy": 12, "medium": 0, "hard": 0}}, "subject easy counts"),
    ]:
        broken = copy.deepcopy(data)
        broken["tracks"][1].update(change)
        with pytest.raises(ValueError, match=message):
            Blueprint.model_validate(broken)
    subject = copy.deepcopy(data)
    subject["tracks"][1]["subjects"][0]["chapters"] = []
    with pytest.raises(ValueError, match="one chapter per item"):
        Blueprint.model_validate(subject)


def test_swaps_replace_a_drawn_chapter() -> None:
    data = blueprint_data()
    physics = next(s for s in data["tracks"][1]["subjects"] if s["subject"] == "physics")
    drawn = physics["chapters"][0]
    swap = {
        "track": "jee_main",
        "subject": "physics",
        "drawn": drawn,
        "replacement": "syn-physics-c9",
        "reason": "the drawn chapter has no text-only question",
        "recorded_by": "owner",
        "recorded_on": "2026-12-02",
    }
    blueprint = Blueprint.model_validate({**data, "swaps": [swap]})
    planned = blueprint.planned_chapters(Track.JEE_MAIN, "physics")
    assert "syn-physics-c9" in planned
    assert planned.count(drawn) == physics["chapters"].count(drawn) - 1
    assert blueprint.planned_chapters(Track.JEE_MAIN, "biology") == []
    with pytest.raises(ValueError, match="not in the jee_main physics draw"):
        Blueprint.model_validate({**data, "swaps": [{**swap, "drawn": "syn-physics-c99"}]})
    with pytest.raises(ValueError, match="at least 10"):
        Blueprint.model_validate({**data, "swaps": [{**swap, "reason": "short"}]})


def test_load_errors(tmp_path: Path) -> None:
    with pytest.raises(BlueprintError, match="cannot read"):
        load_spec(tmp_path / "missing.yaml")
    bad = tmp_path / "bad.yaml"
    bad.write_text("blueprint_id: x\n", "utf-8")
    with pytest.raises(BlueprintError, match="benchmark_version"):
        load_blueprint(bad)
