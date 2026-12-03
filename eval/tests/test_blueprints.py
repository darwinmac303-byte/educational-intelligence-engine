"""The committed blueprints in eval/blueprints/ (owner decision B5 to B7, plan step B-2)."""

from __future__ import annotations

from pathlib import Path

import pytest

from eie_eval.cli import main
from eie_eval.schema.blueprint import load_blueprint, load_spec
from eie_eval.schema.item import Track
from tests.conftest import EVAL_DIR

BLUEPRINTS = EVAL_DIR / "blueprints"


@pytest.mark.parametrize("name", ["pilot-v1", "full-v1-proposed"])
def test_committed_blueprints_are_reproducible(tmp_path: Path, name: str) -> None:
    committed = BLUEPRINTS / f"{name}.yaml"
    blueprint = load_blueprint(committed)
    if blueprint.status == "approved":
        pytest.skip("an approved blueprint is never redrawn")
    tracks = ",".join(str(t.track) for t in blueprint.tracks)
    out = tmp_path / "again.yaml"
    spec = BLUEPRINTS / f"{name}.spec.yaml"
    assert main(["bench", "draw-chapters", str(spec), "--out", str(out), "--tracks", tracks]) == 0
    assert out.read_text("utf-8") == committed.read_text("utf-8"), (
        "the blueprint is out of date with its spec or maps; redraw it"
    )


def test_pilot_spec_is_160_items_at_30_40_30() -> None:
    spec = load_spec(BLUEPRINTS / "pilot-v1.spec.yaml")
    assert not spec.synthetic and str(spec.benchmark_set) == "A" and str(spec.split) == "dev"
    assert {str(t.track): t.items for t in spec.tracks} == {
        "cbse": 40,
        "jee_main": 40,
        "jee_advanced": 40,
        "neet": 40,
    }
    assert spec.limits.max_per_chapter == 2 and spec.limits.max_per_unit == 3
    assert spec.limits.min_per_type == 2 and spec.limits.max_descriptive == {Track.CBSE: 10}
    cbse = next(t for t in spec.tracks if t.track is Track.CBSE)
    assert cbse.class_levels == (11, 12)


def test_pilot_blueprint_shape() -> None:
    blueprint = load_blueprint(BLUEPRINTS / "pilot-v1.yaml")
    assert blueprint.status == "proposed"
    for plan in blueprint.tracks:
        d = plan.difficulty
        assert (d.easy, d.medium, d.hard) == (12, 16, 12)
        assert all(n >= 2 for n in plan.question_types.values())
        for subject in plan.subjects:
            assert all(subject.chapters.count(c) <= 2 for c in subject.chapters)


def test_draw_refuses_unknown_tracks(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    spec = BLUEPRINTS / "pilot-v1.spec.yaml"
    out = tmp_path / "x.yaml"
    assert main(["bench", "draw-chapters", str(spec), "--out", str(out), "--tracks", "gate"]) == 2
    assert "tracks not in the spec: gate" in capsys.readouterr().err
