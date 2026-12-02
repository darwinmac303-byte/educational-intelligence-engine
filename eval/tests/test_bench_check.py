from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
import yaml

from eie_eval.bench.check import check_store, find_duplicates, nearest, recompute_key
from eie_eval.bench.findings import BenchReport, write_report
from eie_eval.bench.policy import load_policy
from eie_eval.bench.store import load_store
from eie_eval.schema.item import Item
from eie_eval.schema.syllabus import load_maps
from tests.bench_helpers import (
    MARKER,
    all_real_maps,
    make_store,
    real_map,
    store_item,
    write_items,
    write_maps,
)

POLICY = load_policy()


def run_check(tmp_path: Path, root: Path, maps: Path | None = None) -> BenchReport:
    maps = maps or all_real_maps(tmp_path / "maps")
    return check_store(load_store(root), POLICY, load_maps(maps))


def codes(report: BenchReport, level: str = "error") -> set[str]:
    return {f.code for f in report.findings if f.level == level}


def test_clean_store_passes(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    write_items(root, "items/jee_main/fam-0001.yaml", [store_item(1)])
    report = run_check(tmp_path, root)
    assert report.ok, report.findings
    assert report.counts["items"] == 1
    assert report.counts["by track"] == {"jee_main": 1}


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"language": "hi"}, "policy.language"),
        ({"benchmark_set": "B"}, "policy.set"),
        ({"media": [{"file": "f.png", "alt_text": "x", "sha256": "c" * 64}]}, "policy.media"),
        ({"split": "test"}, "policy.split"),
        ({"syllabus_ref": {"map_id": "t-unknown"}}, "map.missing"),
        ({"syllabus_ref": {"map_id": "t-neet"}}, "map.track"),
        ({"syllabus_ref": {"chapter": "syn-physics-c9"}}, "map.chapter"),
        ({"syllabus_ref": {"unit": "syn-physics-u2"}}, "map.unit"),
        ({"syllabus_ref": {"topics": ["syn-nope"]}}, "map.topic"),
        ({"pattern_ref": "syn-pat-numeric"}, "map.pattern"),
        ({"pattern_ref": "syn-pat-nope"}, "map.pattern"),
        ({"marking_ref": "syn-mark-nope"}, "map.marking"),
        ({"rights": {"register_id": "RR-0002"}}, "rights.entry"),
        ({"provenance": {"author_id": "author-2"}}, "rights.cover"),
        ({"rights": {"status": "licensed"}}, "rights.status"),
    ],
)  # fmt: skip
def test_item_rules(tmp_path: Path, changes: dict[str, Any], code: str) -> None:
    root = make_store(tmp_path)
    write_items(root, "items/jee_main/f.yaml", [store_item(1, **changes)])
    report = run_check(tmp_path, root)
    assert code in codes(report), report.findings


def test_subject_must_match_the_chapter(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    item = store_item(1, subject="chemistry")
    item["syllabus_ref"] = store_item(1)["syllabus_ref"]
    write_items(root, "items/jee_main/f.yaml", [item])
    assert "map.subject" in codes(run_check(tmp_path, root))


def test_cbse_class_rules(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    write_items(
        root,
        "items/cbse/f.yaml",
        [
            store_item(1, track="cbse", cbse_class=10),
            store_item(2, track="cbse", cbse_class=12),  # unit 1 stands for Class 11
            store_item(3, track="cbse", cbse_class=11),
        ],
    )
    report = run_check(tmp_path, root)
    assert {(f.code, f.where) for f in report.errors} >= {
        ("policy.cbse_class", "it-0001"),
        ("map.class", "it-0002"),
    }
    assert not [f for f in report.errors if f.where == "it-0003"]


def test_hash_must_match_the_question(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    item = store_item(1)
    item["contamination"]["content_hash"] = "b" * 64
    write_items(root, "items/jee_main/f.yaml", [item])
    assert "hash.mismatch" in codes(run_check(tmp_path, root))


def numeric_item(n: int, **answer: Any) -> dict[str, Any]:
    key = {"value": 2.0, "abs_tol": 0.01, "exact": "4/2", "format": "syn-fmt-decimal", **answer}
    return store_item(
        n,
        question_type="numeric",
        pattern_ref="syn-pat-numeric",
        options=[],
        answer={"options": None, "numeric": key},
    )


@pytest.mark.parametrize(
    ("answer", "code"),
    [
        ({"exact": "5/2"}, "key.recompute"),
        ({"exact": "4/"}, "key.exact"),
        ({"exact": "sqrt(-1)"}, "key.exact"),
        ({"unit": "blorps per furlong"}, "key.unit"),
        ({"format": "syn-fmt-integer"}, "map.format"),
        ({"format": "syn-fmt-nope"}, "map.format"),
    ],
)
def test_numeric_keys_are_recomputed(tmp_path: Path, answer: dict[str, Any], code: str) -> None:
    root = make_store(tmp_path)
    write_items(root, "items/jee_main/f.yaml", [numeric_item(1, **answer)])
    assert code in codes(run_check(tmp_path, root))


def test_good_numeric_and_integer_keys_pass(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    integer = store_item(
        2,
        question_type="integer",
        pattern_ref="syn-pat-integer",
        options=[],
        answer={"options": None, "integer": 12, "integer_exact": "3*4"},
    )
    write_items(root, "items/jee_main/f.yaml", [numeric_item(1, unit="m/s"), integer])
    assert run_check(tmp_path, root).ok


@pytest.mark.parametrize(("exact", "code"), [("3*5", "key.recompute"), ("3*", "key.exact")])
def test_integer_keys_are_recomputed(exact: str, code: str) -> None:
    item = Item.model_validate(
        store_item(
            1,
            question_type="integer",
            pattern_ref="syn-pat-integer",
            options=[],
            answer={"options": None, "integer": 12, "integer_exact": exact},
        )
    )
    assert [f.code for f in recompute_key(item)] == [code]


def test_unconfirmed_and_synthetic_maps(tmp_path: Path) -> None:
    maps = write_maps(
        tmp_path / "maps",
        [real_map("jee_main", status="draft", confirmation=None), *_synthetic("jee_main")],
    )
    root = make_store(tmp_path)
    write_items(
        root,
        "items/jee_main/f.yaml",
        [
            store_item(1),
            store_item(2, status="draft"),
            store_item(3, syllabus_ref={"map_id": "syn-jee_main"}),
        ],
    )
    report = run_check(tmp_path, root, maps)
    assert ("map.unconfirmed", "it-0001") in {(f.code, f.where) for f in report.errors}
    assert ("map.unconfirmed", "it-0002") in {(f.code, f.where) for f in report.warnings}
    assert ("map.synthetic", "it-0003") in {(f.code, f.where) for f in report.errors}


def _synthetic(track: str) -> list[dict[str, Any]]:
    from tests.bench_helpers import BUILD_MAP

    return [BUILD_MAP(track)]


def test_pattern_limited_to_subjects(tmp_path: Path) -> None:
    data = real_map("jee_main")
    data["patterns"][0]["subjects"] = ["chemistry"]
    maps = write_maps(tmp_path / "maps", [data])
    root = make_store(tmp_path)
    write_items(root, "items/jee_main/f.yaml", [store_item(1)])
    report = run_check(tmp_path, root, maps)
    assert any("not for this subject" in f.message for f in report.errors)


def test_store_level_rules(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    write_items(root, "items/jee_main/a.yaml", [store_item(1)], canary="EIE-BENCH-CANARY x")
    write_items(root, "items/jee_main/b.yaml", [store_item(2)], benchmark_version="v0")
    write_items(root, "items/neet/c.yaml", [store_item(3)])
    write_items(root, "items/jee_main/d.yaml", [store_item(3)])
    write_items(root, "calibration/e.yaml", [store_item(5)])
    write_items(root, "calibration/f.yaml", [store_item(6, split="train")])
    report = run_check(tmp_path, root)
    found = {(f.code, f.where) for f in report.errors}
    assert ("store.canary", "items/jee_main/a.yaml") in found
    assert ("store.version", "items/jee_main/b.yaml") in found
    assert ("store.folder", "it-0003") in found
    assert ("store.duplicate_id", "it-0003") in found
    assert ("policy.split", "it-0005") in found
    assert not [f for f in report.errors if f.where == "it-0006"]
    assert report.counts["by folder"] == {"calibration": 2, "items": 4}


def test_store_kind_must_match_items(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    write_items(root, "items/jee_main/a.yaml", [store_item(1, synthetic=True)], synthetic=True)
    maps = write_maps(tmp_path / "maps", _synthetic("jee_main"))
    report = run_check(tmp_path, root, maps)
    assert {"store.kind", "policy.origin"} <= codes(report)


def test_synthetic_store_accepts_synthetic_items(tmp_path: Path) -> None:
    root = make_store(tmp_path, synthetic=True)
    write_items(root, "items/jee_main/a.yaml", [store_item(1, synthetic=True)], synthetic=True)
    report = run_check(tmp_path, root, write_maps(tmp_path / "maps", _synthetic("jee_main")))
    assert report.ok, report.findings


def test_duplicates_and_families(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    first = store_item(1)
    exact = store_item(2, stem=first["stem"])
    near = store_item(3, stem=first["stem"] + " Extra words.")
    distinct = store_item(4, stem=store_item(1)["stem"].replace("1", "4", 1))
    distinct["contamination"]["nearest_duplicate"] = {
        "item_id": "it-0001",
        "similarity": 0.9,
        "decision": "distinct",
    }
    wrong_variant = store_item(5, stem=first["stem"].replace("1", "5", 1))
    wrong_variant["contamination"]["nearest_duplicate"] = {
        "item_id": "it-0001",
        "similarity": 0.9,
        "decision": "variant",
    }
    duplicate = store_item(6, stem=first["stem"].replace("1", "6", 1))
    duplicate["contamination"]["nearest_duplicate"] = {
        "item_id": "it-0001",
        "similarity": 0.9,
        "decision": "duplicate",
    }
    split_family = store_item(7, family_id="fam-0001", split="train")
    other_track = store_item(8, family_id="fam-0001", track="neet")
    write_items(root, "items/jee_main/a.yaml", [first, exact, near, distinct, wrong_variant])
    write_items(root, "items/jee_main/b.yaml", [duplicate])
    write_items(root, "calibration/c.yaml", [split_family])
    write_items(root, "items/neet/d.yaml", [other_track])
    report = run_check(tmp_path, root)
    errors = {(f.code, f.where) for f in report.errors}
    assert ("dup.exact", "it-0001") in errors
    assert ("dup.variant", "it-0001") in errors
    assert ("dup.confirmed", "it-0001") in errors
    assert ("family.split", "fam-0001") in errors
    assert ("family.track", "fam-0001") in errors
    pairs = {
        (row["item"], row["other"]) for row in report.tables["Duplicate and near-duplicate pairs"]
    }
    assert ("it-0001", "it-0003") in pairs
    assert not any(f.where == "it-0001" and "it-0004" in f.message for f in report.findings)
    assert "dup.near" in codes(report, "warning")


def test_variant_in_the_same_family_is_accepted(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    first = store_item(1)
    variant = store_item(2, family_id="fam-0001")
    variant["contamination"]["nearest_duplicate"] = {
        "item_id": "it-0001",
        "similarity": 0.95,
        "decision": "variant",
    }
    write_items(root, "items/jee_main/a.yaml", [first, variant])
    report = run_check(tmp_path, root)
    assert report.ok and not report.warnings, report.findings


def test_descriptive_cap(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    items = [
        store_item(
            n,
            track="cbse",
            cbse_class=11,
            question_type="descriptive",
            pattern_ref="syn-pat-descriptive",
            options=[],
            answer={
                "options": None,
                "reference_text": "x",
                "marking_points": [{"point": "x", "marks": 1}],
            },
        )
        for n in range(1, 12)
    ]
    write_items(root, "items/cbse/a.yaml", items)
    report = run_check(tmp_path, root)
    assert ("policy.descriptive", "cbse") in {(f.code, f.where) for f in report.errors}


def test_reports_never_contain_item_text(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    bad = store_item(1)
    bad["answer"] = {"options": ["Z"]}
    write_items(root, "items/jee_main/a.yaml", [bad, store_item(2), store_item(3)])
    (root / "items/jee_main/broken.yaml").write_text(f"items: [{MARKER}", encoding="utf-8")
    report = run_check(tmp_path, root)
    assert not report.ok
    json_path, md_path = write_report(report, root / "reports")
    for path in (json_path, md_path):
        text = path.read_text(encoding="utf-8")
        assert MARKER not in text
        assert str(root) not in text
    assert json.loads(json_path.read_text())["ok"] is False
    again, _ = write_report(report, root / "reports")
    assert again.name == json_path.name.replace(".json", "-2.json")


def test_register_problems(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    (root / "register" / "rights-register.yaml").write_text("entries: [", encoding="utf-8")
    write_items(root, "items/jee_main/a.yaml", [store_item(1)])
    report = run_check(tmp_path, root)
    assert {"register", "rights.register"} <= codes(report)

    other = make_store(tmp_path, name="other")
    register = yaml.safe_load((other / "register" / "rights-register.yaml").read_text())
    register["entries"][0]["status"] = "permission_pending"
    register["entries"].append(dict(register["entries"][0], version=2, status="refused"))
    register["entries"][0]["status"] = "owned"
    (other / "register" / "rights-register.yaml").write_text(yaml.safe_dump(register), "utf-8")
    write_items(other, "items/jee_main/a.yaml", [store_item(1)])
    assert "rights.refused" in codes(run_check(tmp_path, other))


def test_pending_rights_warn(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    register = yaml.safe_load((root / "register" / "rights-register.yaml").read_text())
    register["entries"].append(dict(register["entries"][0], version=2, status="permission_pending"))
    (root / "register" / "rights-register.yaml").write_text(yaml.safe_dump(register), "utf-8")
    write_items(
        root, "items/jee_main/a.yaml", [store_item(1, rights={"status": "permission_pending"})]
    )
    report = run_check(tmp_path, root)
    assert report.ok and "rights.pending" in codes(report, "warning")


def test_register_kind_must_match_store(tmp_path: Path) -> None:
    root = make_store(tmp_path, synthetic=True)
    register = {"register_version": 1, "synthetic": False, "entries": []}
    (root / "register" / "rights-register.yaml").write_text(yaml.safe_dump(register), "utf-8")
    report = run_check(tmp_path, root, write_maps(tmp_path / "maps", _synthetic("jee_main")))
    assert "register.kind" in codes(report)


def test_v1_chapter_field_warns(tmp_path: Path) -> None:
    root = make_store(tmp_path)
    write_items(root, "items/jee_main/a.yaml", [store_item(1, chapter="old chapter name")])
    assert "schema.chapter" in codes(run_check(tmp_path, root), "warning")


def test_duplicate_search_helpers() -> None:
    from eie_eval.bench.check import Placed

    items = [Item.model_validate(store_item(n)) for n in (1, 2)]
    placed = [Placed(i, "items/jee_main/a.yaml", "items") for i in items]
    assert find_duplicates(placed, 1.01) == []
    assert len(find_duplicates(placed, 0.1)) == 1
    best = nearest(placed)
    assert best["it-0001"][0] == "it-0002" and 0 < best["it-0001"][1] < 1
    assert nearest(placed[:1]) == {}
