from __future__ import annotations

import csv
import io
import json
import socket
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest
import yaml

from eie_eval.cli import main
from eie_eval.config import load_config
from eie_eval.report import build_report, write_report
from eie_eval.runner import run
from eie_eval.schema.result import read_results
from tests.conftest import EVAL_DIR, ITEMS, NetworkBlockedError


def _run(write_config: Any, changes: dict[str, Any] | None = None, folder: str = "cfg") -> Path:
    return run(load_config(write_config(changes, folder=folder))).run_dir


def test_report_is_per_track_and_never_pooled(write_config: Any) -> None:
    run_dir = _run(write_config)
    md_path, csv_path = write_report(run_dir)
    markdown = md_path.read_text(encoding="utf-8")
    for heading in ("## CBSE", "## JEE Main", "## JEE Advanced", "## NEET"):
        assert heading in markdown
    assert "never pooled" in markdown
    assert "SYNTHETIC test items" in markdown and "SYNTHETIC marking" in markdown
    assert "SIMULATED" in markdown and "simulated, nothing spent" in markdown
    rows = list(csv.DictReader(io.StringIO(csv_path.read_text(encoding="utf-8"))))
    track_rows = [r for r in rows if r["group_by"] == "track"]
    assert sorted(r["track"] for r in track_rows) == ["cbse", "jee_advanced", "jee_main", "neet"]
    assert all(r["track"] in {"cbse", "jee_main", "jee_advanced", "neet"} for r in rows)
    # 12 items per track: every track row is below the n<30 threshold and says so.
    assert all("small sample" in r["flags"] and "PROPOSED" in r["flags"] for r in track_rows)


def test_report_counts_match_results(write_config: Any) -> None:
    run_dir = _run(write_config)
    _, csv_path = write_report(run_dir)
    records = read_results(run_dir / "results.jsonl")
    rows = list(csv.DictReader(io.StringIO(csv_path.read_text(encoding="utf-8"))))
    for row in (r for r in rows if r["group_by"] == "track"):
        in_track = [r for r in records if str(r.track) == row["track"]]
        correct = sum(r.outcome == "correct" for r in in_track)
        scored = sum(r.outcome not in ("needs_human", "error") for r in in_track)
        assert (int(row["n"]), int(row["scored"]), int(row["correct"])) == (
            len(in_track),
            scored,
            correct,
        )
        assert row["accuracy"] == f"{correct / scored:.4f}"


def test_report_threshold_and_empty_groups(write_config: Any) -> None:
    run_dir = _run(write_config, {"small_sample_threshold": 5, "tracks": ["neet"]})
    manifest = json.loads((run_dir / "manifest.json").read_text(encoding="utf-8"))
    records = read_results(run_dir / "results.jsonl")
    markdown, table = build_report(manifest, records)
    assert "## NEET" in markdown and "## CBSE" not in markdown
    track_row = next(r for r in csv.DictReader(io.StringIO(table)) if r["group_by"] == "track")
    assert "small sample" not in track_row["flags"]
    # A group where every answer awaits a human has no accuracy.
    human_only = next(r for r in csv.DictReader(io.StringIO(table)) if r["group"] == "descriptive")
    assert human_only["accuracy"] == "" and human_only["flags"] == "no scored items"
    no_responses = [r.model_copy(update={"response": None, "verifier": None}) for r in records]
    markdown, _ = build_report(manifest, no_responses)
    assert "Tokens: none" in markdown and "no checkable answers" in markdown


def test_report_labels_replay_and_real_costs(write_config: Any) -> None:
    run_dir = _run(write_config, {"tracks": ["cbse"]})
    manifest = json.loads((run_dir / "manifest.json").read_text(encoding="utf-8"))
    records = read_results(run_dir / "results.jsonl")
    replay, _ = build_report({**manifest, "cost_kind": "none"}, records)
    assert "Replayed responses" in replay and "replay, nothing spent" in replay
    real, _ = build_report({**manifest, "cost_kind": "real"}, records)
    assert "SIMULATED" not in real and "(real)" in real and "(simulated)" not in real


# --- CLI ----------------------------------------------------------------------


def test_cli_validate_items(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["validate-items", str(ITEMS)]) == 0
    out = capsys.readouterr().out
    assert "OK: 48 synthetic items" in out and "neet: 12" in out


def test_cli_validate_items_reports_every_error(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    bad = tmp_path / "bad.yaml"
    bad.write_text(
        yaml.safe_dump(
            {"meta": {"synthetic": True, "description": "x"}, "items": [{"id": "a"}, {"id": "b"}]}
        ),
        encoding="utf-8",
    )
    assert main(["validate-items", str(bad)]) == 2
    err = capsys.readouterr().err
    assert "invalid items" in err and "a" in err and "b" in err


def test_cli_run_report_score_compare(
    write_config: Any, capsys: pytest.CaptureFixture[str]
) -> None:
    cfg_a = write_config(folder="a")
    cfg_b = write_config({"provider": {"options": {"accuracy": 0.4}}}, folder="b")
    assert main(["run", str(cfg_a), "--stop-after", "5"]) == 0
    assert "interrupted" in capsys.readouterr().out
    partial = next((cfg_a.parent / "runs").iterdir()) / "report.md"
    assert "Run not complete" in partial.read_text(encoding="utf-8")
    assert main(["run", str(cfg_a)]) == 0
    out = capsys.readouterr().out
    assert "complete" in out and "items 48/48" in out and "simulated" in out
    report = (next((cfg_a.parent / "runs").iterdir()) / "report.md").read_text(encoding="utf-8")
    assert "Run status: complete (48 of 48 items done)" in report
    assert "Run not complete" not in report
    assert main(["run", str(cfg_b)]) == 0
    run_a = load_config(cfg_a)
    run_dir_a = next((cfg_a.parent / "runs").iterdir())
    run_dir_b = next((cfg_b.parent / "runs").iterdir())
    assert run_a.config.run_name in run_dir_a.name
    capsys.readouterr()
    assert main(["report", str(run_dir_a)]) == 0
    assert (run_dir_a / "report.md").exists() and (run_dir_a / "report.csv").exists()
    assert main(["score", str(cfg_a)]) == 0
    assert "re-scored 48 results" in capsys.readouterr().out
    assert main(["compare", str(run_dir_a), str(run_dir_b), "--seed", "3"]) == 0
    table = capsys.readouterr().out
    assert table.count("\n") == 6  # header, rule and one row per track
    assert "| CBSE |" in table and "McNemar" in table


def test_cli_spend_cap_exit_code(write_config: Any, capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["run", str(write_config({"spend_cap_inr": "0"}))]) == 3
    assert "spend_cap_reached" in capsys.readouterr().out


@pytest.mark.parametrize("command", ["run", "score", "report"])
def test_cli_missing_inputs_exit_2(
    command: str, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert main([command, str(tmp_path / "missing")]) == 2
    assert capsys.readouterr().err.startswith("error: ")


def test_cli_sample_size(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["sample-size"]) == 0
    out = capsys.readouterr().out
    assert "| 0 | 736 |" in out and "| 1 | 1,113 |" in out and "| 2 | 1,443 |" in out
    assert main(["sample-size", "--sides", "one", "--errors", "0"]) == 0
    assert "| 0 | 598 |" in capsys.readouterr().out


def test_cli_rejects_unknown_command() -> None:
    with pytest.raises(SystemExit):
        main(["launch-rockets"])


def test_module_entry_point_runs() -> None:
    result = subprocess.run(
        [sys.executable, "-m", "eie_eval", "sample-size", "--errors", "0"],
        cwd=EVAL_DIR,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    assert "| 0 | 736 |" in result.stdout


# --- Network block --------------------------------------------------------------


def test_tests_cannot_reach_the_network() -> None:
    with pytest.raises(NetworkBlockedError):
        socket.create_connection(("example.com", 443), timeout=1)
    with pytest.raises(NetworkBlockedError):
        socket.getaddrinfo("example.com", 443)
    sock = socket.socket()
    try:
        with pytest.raises(NetworkBlockedError):
            sock.connect(("127.0.0.1", 9))
    finally:
        sock.close()
