from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
import yaml

from eie_eval.config import ConfigError, load_config
from eie_eval.runner import RunError, rescore, run
from eie_eval.schema.result import Outcome, read_results
from tests.conftest import valid_item


def _results_bytes(run_dir: Path) -> bytes:
    return (run_dir / "results.jsonl").read_bytes()


def test_end_to_end_mock_run(write_config: Any) -> None:
    summary = run(load_config(write_config()))
    assert summary.status == "complete"
    assert summary.items_done == summary.items_total == 48
    records = read_results(summary.run_dir / "results.jsonl")
    assert len(records) == 48
    assert {r.cost.kind for r in records} == {"simulated"}
    assert Decimal(0) < summary.spent_inr <= Decimal("100")
    assert summary.spent_inr == sum((r.cost.inr for r in records), Decimal(0))
    outcomes = {r.outcome for r in records}
    assert {Outcome.CORRECT, Outcome.INCORRECT, Outcome.NEEDS_HUMAN} <= outcomes
    status = json.loads((summary.run_dir / "status.json").read_text(encoding="utf-8"))
    assert status["status"] == "complete" and status["cost_kind"] == "simulated"
    manifest = json.loads((summary.run_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["inputs"]["items"]["synthetic"] is True
    assert manifest["inputs"]["prices"]["status"] == "mock"
    assert manifest["run_hash"] == summary.run_hash


def test_same_config_and_seed_give_identical_results(write_config: Any) -> None:
    first = run(load_config(write_config(folder="a")))
    second = run(load_config(write_config(folder="b")))
    assert first.run_hash == second.run_hash
    assert _results_bytes(first.run_dir) == _results_bytes(second.run_dir)
    assert (first.run_dir / "manifest.json").read_bytes() == (
        second.run_dir / "manifest.json"
    ).read_bytes()


def test_different_seed_changes_hash_and_results(write_config: Any) -> None:
    first = run(load_config(write_config(folder="a")))
    second = run(load_config(write_config({"seed": 8}, folder="b")))
    assert first.run_hash != second.run_hash
    assert _results_bytes(first.run_dir) != _results_bytes(second.run_dir)


def test_resume_never_calls_an_item_twice(write_config: Any) -> None:
    reference = run(load_config(write_config(folder="ref")))
    config = load_config(write_config(folder="resumed"))
    part = run(config, stop_after=10)
    assert part.status == "interrupted" and part.items_done == 10
    rest = run(config)
    assert rest.status == "complete" and rest.items_done == 48
    first_items = {c.split("#")[0] for c in part.calls}
    second_items = {c.split("#")[0] for c in rest.calls}
    assert not first_items & second_items
    assert len(first_items | second_items) == 48
    assert _results_bytes(rest.run_dir) == _results_bytes(reference.run_dir)
    again = run(config)
    assert again.calls == [] and again.status == "complete"


def test_resume_after_a_torn_write(write_config: Any) -> None:
    reference = run(load_config(write_config(folder="ref")))
    config = load_config(write_config(folder="torn"))
    part = run(config, stop_after=5)
    results = part.run_dir / "results.jsonl"
    lines = results.read_bytes().splitlines(keepends=True)
    results.write_bytes(b"".join(lines[:4]) + lines[4][:40])  # half of the fifth line
    rest = run(config)
    assert rest.calls[0].startswith(json.loads(lines[4])["item_id"])
    assert _results_bytes(rest.run_dir) == _results_bytes(reference.run_dir)


def test_changed_manifest_blocks_resume(write_config: Any) -> None:
    config = load_config(write_config())
    part = run(config, stop_after=1)
    (part.run_dir / "manifest.json").write_text("{}\n", encoding="utf-8")
    with pytest.raises(RunError, match="differs"):
        run(config)


def test_spend_cap_stops_the_run(write_config: Any) -> None:
    summary = run(load_config(write_config({"spend_cap_inr": "1"})))
    assert summary.status == "spend_cap_reached"
    assert 0 < summary.items_done < 48
    assert summary.spent_inr <= Decimal("1")
    status = json.loads((summary.run_dir / "status.json").read_text(encoding="utf-8"))
    assert status["status"] == "spend_cap_reached" and "cap" in status["reason"]


def test_zero_cap_makes_no_call(write_config: Any) -> None:
    summary = run(load_config(write_config({"spend_cap_inr": "0"})))
    assert summary.status == "spend_cap_reached"
    assert summary.calls == [] and summary.items_done == 0 and summary.spent_inr == 0


def test_retries_and_errors(write_config: Any) -> None:
    sleeps: list[float] = []
    changes = {
        "provider": {"options": {"timeout_rate": 0.5, "unparseable_rate": 0.0}},
        "retry_backoff_s": 0.5,
    }
    summary = run(load_config(write_config(changes)), sleep=sleeps.append)
    records = read_results(summary.run_dir / "results.jsonl")
    retried = [r for r in records if r.attempts > 1]
    errors = [r for r in records if r.status == "error"]
    assert retried and errors
    assert all(r.attempts == 3 and r.error_kind == "timeout" for r in errors)
    assert all(r.outcome is Outcome.ERROR and r.cost.inr > 0 for r in errors)  # worst case charged
    assert sleeps and set(sleeps) <= {0.5, 1.0}


def test_rate_limits_are_not_charged(write_config: Any) -> None:
    changes = {
        "provider": {"options": {"timeout_rate": 0.0, "rate_limit_rate": 1.0}},
        "max_retries": 1,
    }
    summary = run(load_config(write_config(changes)))
    records = read_results(summary.run_dir / "results.jsonl")
    assert all(r.error_kind == "rate_limited" and r.attempts == 2 for r in records)
    assert summary.spent_inr == 0


def test_reasoning_tokens_are_priced(write_config: Any) -> None:
    changes = {"provider": {"model": "mock-model-b", "options": {"reasoning_tokens": [100, 100]}}}
    summary = run(load_config(write_config(changes)))
    record = next(
        r for r in read_results(summary.run_dir / "results.jsonl") if r.response and r.attempts == 1
    )
    assert record.response is not None
    usage = record.response.usage
    # mock-model-b: $3 input, $15 output, $15 reasoning per million tokens.
    expected = (
        Decimal(usage.input_tokens) * 3 + Decimal(usage.output_tokens + 100) * 15
    ) / 1_000_000
    assert usage.reasoning_tokens == 100
    assert record.cost.usd == expected.quantize(Decimal("0.00000001"))
    assert record.cost.inr == (record.cost.usd * 88).quantize(Decimal("0.000001"))


def test_batch_halves_cost(write_config: Any) -> None:
    opts = {"provider": {"options": {"timeout_rate": 0.0, "unparseable_rate": 0.0}}}
    full = run(load_config(write_config(opts, folder="full")))
    half = run(load_config(write_config({**opts, "batch": True}, folder="half")))
    assert half.spent_inr == pytest.approx(full.spent_inr / 2, abs=Decimal("0.0001"))


def test_track_filter(write_config: Any) -> None:
    summary = run(load_config(write_config({"tracks": ["neet"]})))
    records = read_results(summary.run_dir / "results.jsonl")
    assert len(records) == 12 and {r.track for r in records} == {"neet"}


def _write_items(tmp_path: Path, items: list[dict[str, Any]], synthetic: bool = False) -> Path:
    path = tmp_path / "items.yaml"
    path.write_text(
        yaml.safe_dump({"meta": {"synthetic": synthetic, "description": "test"}, "items": items}),
        encoding="utf-8",
    )
    return path


def test_only_frozen_real_items_run(tmp_path: Path, write_config: Any) -> None:
    items = _write_items(tmp_path, [valid_item(status="draft")])
    with pytest.raises(RunError, match="only frozen"):
        run(load_config(write_config({"items": str(items)})))


def test_frozen_real_items_run(tmp_path: Path, write_config: Any) -> None:
    items = _write_items(tmp_path, [valid_item()])
    summary = run(load_config(write_config({"items": str(items)})))
    assert summary.items_done == 1


def test_empty_track_filter_is_an_error(tmp_path: Path, write_config: Any) -> None:
    items = _write_items(tmp_path, [valid_item()])
    with pytest.raises(RunError, match="no items"):
        run(load_config(write_config({"items": str(items), "tracks": ["cbse"]})))


def test_price_file_required_for_mock(write_config: Any) -> None:
    with pytest.raises(RunError, match="price file"):
        run(load_config(write_config({"prices": None})))


def test_replay_reproduces_outcomes_for_free(tmp_path: Path, write_config: Any) -> None:
    original = run(load_config(write_config(folder="orig")))
    replay_changes = {
        "prices": None,
        "provider": {"name": "replay", "model": "mock-model-a",
                     "options": {"results": str(original.run_dir / "results.jsonl")}},
        "max_retries": 0,
    }  # fmt: skip
    replay_cfg = write_config(replay_changes, folder="replay")
    data = yaml.safe_load(replay_cfg.read_text(encoding="utf-8"))
    data["provider"]["options"] = {"results": str(original.run_dir / "results.jsonl")}
    replay_cfg.write_text(yaml.safe_dump(data), encoding="utf-8")
    replayed = run(load_config(replay_cfg))
    before = {r.item_id: r for r in read_results(original.run_dir / "results.jsonl")}
    after = {r.item_id: r for r in read_results(replayed.run_dir / "results.jsonl")}
    assert replayed.spent_inr == 0
    for item_id, record in after.items():
        assert record.cost.kind == "none" and record.cost.inr == 0
        if before[item_id].status == "ok":
            assert record.outcome is before[item_id].outcome
        else:
            assert record.error_kind == "replay_missing"


def test_replay_needs_a_results_path(write_config: Any) -> None:
    cfg = write_config({"prices": None, "provider": {"name": "replay", "options": {}}})
    data = yaml.safe_load(cfg.read_text(encoding="utf-8"))
    data["provider"]["options"] = {}
    cfg.write_text(yaml.safe_dump(data), encoding="utf-8")
    with pytest.raises(ValueError, match=r"options\.results"):
        run(load_config(cfg))


def test_rescore_matches_original_scores(write_config: Any) -> None:
    config = load_config(write_config())
    summary = run(config)
    path, records = rescore(config)
    assert path.read_bytes() == _results_bytes(summary.run_dir)
    assert len(records) == 48


def test_rescore_without_a_run(write_config: Any) -> None:
    with pytest.raises(RunError, match="no run found"):
        rescore(load_config(write_config()))


def test_config_errors(tmp_path: Path, write_config: Any) -> None:
    with pytest.raises(ConfigError, match="cannot read"):
        load_config(tmp_path / "missing.yaml")
    bad = write_config({"spend_cap_inr": "-1"})
    with pytest.raises(ConfigError, match="invalid config"):
        load_config(bad)
    no_cap = write_config()
    data = yaml.safe_load(no_cap.read_text(encoding="utf-8"))
    del data["spend_cap_inr"]
    no_cap.write_text(yaml.safe_dump(data), encoding="utf-8")
    with pytest.raises(ConfigError, match="spend_cap_inr"):
        load_config(no_cap)


def test_config_hash_ignores_key_order(tmp_path: Path, write_config: Any) -> None:
    path = write_config()
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    reordered = tmp_path / "reordered.yaml"
    reordered.write_text(
        yaml.safe_dump(dict(reversed(list(data.items()))), sort_keys=False), encoding="utf-8"
    )
    assert load_config(path).config_hash == load_config(reordered).config_hash
