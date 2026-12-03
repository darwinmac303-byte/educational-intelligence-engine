"""End-to-end runs of ``python -m eie_eval bench …`` on temporary synthetic stores."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
import yaml

from eie_eval.bench.store import STORE_FOLDERS, StoreError, init_store, load_store
from eie_eval.cli import main
from eie_eval.schema.item import ReviewChecklist, load_item_set
from tests.bench_helpers import MARKER, VERSION, canary, store_item, write_items
from tests.conftest import EVAL_DIR, FIXTURES

SPEC = FIXTURES / "synthetic-blueprint.spec.yaml"


def new_store(tmp_path: Path) -> Path:
    root = tmp_path / "store"
    assert main(["bench", "init-store", str(root), "--synthetic"]) == 0
    return root


def bench(*args: str) -> int:
    return main(["bench", *args])


def last_report(root: Path, kind: str) -> dict[str, Any]:
    path = max((root / "reports").glob(f"{kind}-*.json"), key=lambda p: p.stat().st_mtime_ns)
    data: dict[str, Any] = json.loads(path.read_text("utf-8"))
    return data


def fill(form: Path, answer: str) -> None:
    data = yaml.safe_load(form.read_text("utf-8"))
    data["reviewed_on"] = "2026-12-02"
    for entry in data["entries"]:
        entry.update(
            answer_given=answer,
            minutes=3,
            checklist=dict.fromkeys(ReviewChecklist.model_fields, True),
            decision="accept",
        )
    form.write_text(yaml.safe_dump(data), "utf-8")


def test_init_store_layout(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = new_store(tmp_path)
    out = capsys.readouterr().out
    assert "synthetic (dry-run)" in out and "EIE-BENCH-CANARY" in out
    for folder in STORE_FOLDERS:
        assert (root / folder).is_dir()
    config = yaml.safe_load((root / "store.yaml").read_text("utf-8"))
    assert config["synthetic"] is True and config["benchmark_version"] == VERSION
    readme = (root / "README.md").read_text("utf-8")
    assert config["canary"] in readme and "{{" not in readme
    for template in (root / "templates").iterdir():
        text = template.read_text("utf-8")
        assert "{{" not in text, template.name
    item_template = yaml.safe_load((root / "templates" / "item-template.yaml").read_text("utf-8"))
    assert item_template["meta"]["canary"] == config["canary"]
    register = yaml.safe_load((root / "register" / "rights-register.yaml").read_text("utf-8"))
    assert register == {"register_version": 1, "synthetic": True, "entries": []}


def test_init_store_refusals(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = new_store(tmp_path)
    assert bench("init-store", str(root)) == 2
    assert "not empty" in capsys.readouterr().err
    assert bench("init-store", str(EVAL_DIR / "never-a-store")) == 2
    assert "inside the EIE repository" in capsys.readouterr().err
    assert not (EVAL_DIR / "never-a-store").exists()
    with pytest.raises(StoreError, match="inside the EIE repository"):
        load_store(EVAL_DIR)
    with pytest.raises(StoreError, match=r"no store\.yaml"):
        load_store(tmp_path)
    (tmp_path / "bad").mkdir()
    (tmp_path / "bad" / "store.yaml").write_text("canary: nope\n", "utf-8")
    with pytest.raises(StoreError, match="invalid store config"):
        load_store(tmp_path / "bad")


def test_two_stores_get_different_canaries(tmp_path: Path) -> None:
    first = init_store(tmp_path / "a", VERSION)
    second = init_store(tmp_path / "b", VERSION)
    assert first.canary != second.canary
    assert first.synthetic is False


def test_check_hash_splits_and_dedupe(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = new_store(tmp_path)
    stale = store_item(2, synthetic=True)
    stale["stem"] += " Edited after hashing."
    write_items(root, "items/jee_main/fam.yaml", [store_item(1, synthetic=True), stale], True)
    write_items(
        root, "calibration/cal.yaml", [store_item(3, synthetic=True, family_id="fam-cal")], True
    )

    assert bench("check", str(root)) == 1  # stale hash and calibration split
    codes = {f["code"] for f in last_report(root, "check")["findings"]}
    assert {"hash.mismatch", "policy.split"} <= codes, codes

    assert bench("hash", str(root)) == 0
    assert "status: submitted" in (root / "items/jee_main/fam.yaml").read_text("utf-8")
    assert bench("hash", str(root), "--write") == 0
    assert "hashed 1 items" in capsys.readouterr().out

    assert bench("assign-splits", str(root), "--write") == 0
    assert "changed 1 items" in capsys.readouterr().out
    calibration = load_item_set(root / "calibration/cal.yaml").items
    assert [i.split for i in calibration] == ["train"]

    assert bench("check", str(root)) == 0, last_report(root, "check")["findings"]

    out = tmp_path / "reports"
    assert bench("dedupe", str(root), "--out", str(out), "--threshold", "0.5") == 0
    pairs = json.loads(next(out.glob("dedupe-*.json")).read_text("utf-8"))
    assert pairs["counts"]["pairs"] == 3
    assert {f["code"] for f in pairs["findings"]} == {"dup.near"}
    for report in [*out.iterdir(), *(root / "reports").iterdir()]:
        assert MARKER not in report.read_text("utf-8"), report.name


def test_hash_refuses_changed_frozen_items(tmp_path: Path) -> None:
    root = new_store(tmp_path)
    reviews = [
        {
            "reviewer_id": f"rev-{n}",
            "decision": "accept",
            "reviewed_on": "2026-12-02",
            "answer_matches_key": True,
        }
        for n in (1, 2)
    ]
    item = store_item(1, synthetic=True, status="frozen", reviews=reviews)
    item["stem"] += " Changed."
    write_items(root, "items/jee_main/fam.yaml", [item], True)
    assert bench("hash", str(root), "--write") == 1
    assert "hash.locked" in {f["code"] for f in last_report(root, "hash")["findings"]}


def test_splits_refuse_a_family_in_two_folders(tmp_path: Path) -> None:
    root = new_store(tmp_path)
    write_items(root, "items/jee_main/a.yaml", [store_item(1, synthetic=True)], True)
    write_items(
        root,
        "calibration/b.yaml",
        [store_item(2, synthetic=True, family_id="fam-0001", split="train")],
        True,
    )
    assert bench("assign-splits", str(root), "--write") == 1
    assert "family.folder" in {f["code"] for f in last_report(root, "splits")["findings"]}


def test_review_round_trip(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = new_store(tmp_path)
    write_items(root, "items/jee_main/fam.yaml", [store_item(1, synthetic=True)], True)
    for reviewer in ("rev-1", "rev-2"):
        assert bench("packet", str(root), "--reviewer", reviewer, "--items", "it-0001") == 0
    out = capsys.readouterr().out
    forms = sorted((root / "reviews" / "forms").glob("*.yaml"))
    assert len(forms) == 2 and "reviews/forms/" in out
    for form in forms:
        fill(form, "B")
    assert bench("compare", str(root)) == 0
    assert last_report(root, "compare")["counts"]["by next step"] == {"ready_to_freeze": 1}
    assert bench("freeze", str(root)) == 0
    assert "status: submitted" in (root / "items/jee_main/fam.yaml").read_text("utf-8")
    assert bench("freeze", str(root), "--write") == 0
    assert "manifest: manifests/freeze-" in capsys.readouterr().out
    assert load_item_set(root / "items/jee_main/fam.yaml").items[0].status == "frozen"


def test_packet_refuses_a_store_with_file_errors(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = new_store(tmp_path)
    (root / "items" / "jee_main" / "bad.yaml").write_text("items: [", "utf-8")
    assert bench("packet", str(root), "--reviewer", "rev-1", "--items", "it-0001") == 2
    assert "run `bench check` first" in capsys.readouterr().err


def test_draw_and_coverage(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    blueprint = tmp_path / "blueprint.yaml"
    assert bench("draw-chapters", str(SPEC), "--out", str(blueprint)) == 0
    assert "jee_advanced: 13 items, 4/5/4" in capsys.readouterr().out
    text = blueprint.read_text("utf-8")
    assert text.startswith("# Generated by")
    assert bench("draw-chapters", str(SPEC), "--out", str(tmp_path / "again.yaml")) == 0
    assert (tmp_path / "again.yaml").read_text("utf-8") == text

    root = new_store(tmp_path)
    write_items(root, "items/jee_main/fam.yaml", [store_item(1, synthetic=True)], True)
    assert bench("coverage", str(root), "--blueprint", str(blueprint)) == 1
    report = last_report(root, "coverage")
    assert report["counts"]["items counted"] == 1
    assert "coverage.total" in {f["code"] for f in report["findings"]}

    data = yaml.safe_load(text)
    data.update(status="approved", approval={"approved_by": "owner", "approved_on": "2026-12-02"})
    blueprint.write_text(yaml.safe_dump(data), "utf-8")
    assert bench("draw-chapters", str(SPEC), "--out", str(blueprint)) == 2
    assert "never redrawn" in capsys.readouterr().err


def test_draw_with_a_map_folder(tmp_path: Path) -> None:
    maps = FIXTURES / "synthetic-syllabus"
    out = tmp_path / "bp.yaml"
    assert bench("draw-chapters", str(SPEC), "--out", str(out), "--maps", str(maps)) == 0
    assert bench("draw-chapters", str(SPEC), "--out", str(out), "--maps", str(tmp_path)) == 2


def test_validate_map_and_hash_source(capsys: pytest.CaptureFixture[str]) -> None:
    maps = sorted((EVAL_DIR / "syllabus").glob("*.yaml"))
    assert bench("validate-map", *map(str, maps)) == 0
    out = capsys.readouterr().out
    assert out.count("OK: ") == len(maps)
    assert bench("hash-source", str(SPEC)) == 0
    assert SPEC.name in capsys.readouterr().out


def test_a_real_store_uses_the_real_maps(tmp_path: Path) -> None:
    root = tmp_path / "real"
    assert bench("init-store", str(root)) == 0
    assert bench("check", str(root), "--out", str(tmp_path / "out")) == 0
    assert canary(root).startswith("EIE-BENCH-CANARY ")
