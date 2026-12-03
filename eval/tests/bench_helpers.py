"""Builders for bench tests: temporary stores, maps and items (all test data)."""

from __future__ import annotations

import copy
import runpy
from pathlib import Path
from typing import Any

import yaml

from eie_eval.bench.store import init_store
from eie_eval.bench.textnorm import content_hash
from eie_eval.schema.item import Item
from tests.conftest import FIXTURES, deep_merge

SYNTHETIC_MAPS = FIXTURES / "synthetic-syllabus"
_MAPGEN = runpy.run_path(str(FIXTURES / "generate_synthetic_maps.py"))
BUILD_MAP = _MAPGEN["build"]
VERSION = "EIE-Bench v1.0-pilot"
MARKER = "QQ-UNIQUE-ITEM-TEXT-MARKER"  # must never appear in a report


def real_map(track: str, **changes: Any) -> dict[str, Any]:
    """A non-synthetic, confirmed map with placeholder content (test data only)."""
    data: dict[str, Any] = copy.deepcopy(BUILD_MAP(track))
    data.update(
        map_id=f"t-{track}",
        synthetic=False,
        exam_cycle="test-cycle",
        status="confirmed",
        confirmation={"confirmed_by": "owner", "confirmed_on": "2026-12-01"},
        sources=[
            {
                "id": "syn-src",
                "title": "Test source",
                "publisher": "Test publisher",
                "exam_cycle": "test-cycle",
                "received_via": "owner_upload",
                "url": "https://example.invalid/test.pdf",
                "retrieved_on": "2026-12-01",
                "sha256": "a" * 64,
                "size_bytes": 10,
            }
        ],
    )
    return deep_merge(data, changes)


def write_maps(directory: Path, maps: list[dict[str, Any]]) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    for data in maps:
        (directory / f"{data['map_id']}.yaml").write_text(yaml.safe_dump(data), "utf-8")
    return directory


def all_real_maps(directory: Path) -> Path:
    return write_maps(
        directory, [real_map(t) for t in ("cbse", "jee_main", "jee_advanced", "neet")]
    )


def finish(item: dict[str, Any]) -> dict[str, Any]:
    """Record the content hash (computed on a draft copy) and return the item."""
    draft = copy.deepcopy(item)
    draft["status"] = "draft"
    draft["contamination"]["content_hash"] = None
    item["contamination"]["content_hash"] = content_hash(Item.model_validate(draft))
    return item


def store_item(n: int = 1, synthetic: bool = False, **changes: Any) -> dict[str, Any]:
    """A submitted pilot item. Real items cite the ``t-<track>`` test maps."""
    track = changes.get("track", "jee_main")
    subject = changes.get("subject", "physics")
    map_id = f"syn-{track}" if synthetic else f"t-{track}"
    item: dict[str, Any] = {
        "id": f"it-{n:04d}",
        "family_id": f"fam-{n:04d}",
        "version": 1,
        "status": "submitted",
        "benchmark_set": "A",
        "split": "dev",
        "track": track,
        "subject": subject,
        "chapter": None,
        "cbse_class": None,
        "language": "en",
        "syllabus_ref": {
            "map_id": map_id,
            "unit": f"syn-{subject}-u1",
            "chapter": f"syn-{subject}-c1",
            "topics": [f"syn-{subject}-c1-t1"],
        },
        "pattern_ref": "syn-pat-mcq_single",
        "marking_ref": "syn-mark-all",
        "question_type": "mcq_single",
        "difficulty": "medium",
        "skill": "conceptual",
        "expected_solve_minutes": 3,
        "stem": f"{'[SYNTHETIC TEST ITEM] ' if synthetic else ''}{MARKER} question number {n} "
        f"with its own wording {n * 7919} and more words {n * 104729}.",
        "options": [{"label": "A", "text": "1"}, {"label": "B", "text": "2"}],
        "answer": {"options": ["B"]},
        "reference_solution": f"{MARKER} solution.",
        "provenance": {
            "origin": "synthetic" if synthetic else "original",
            "author_id": "author-1",
            "created_on": "2026-12-01",
            "originality_declaration": True,
            "ai_assistance": "none",
        },
        "rights": (
            {"status": "not_applicable"}
            if synthetic
            else {"status": "owned", "register_id": "RR-0001"}
        ),
        "contamination": {
            "label": "clean",
            "checked_on": "2026-12-01",
            "web_check": {
                "checked_by": "author-1",
                "checked_on": "2026-12-01",
                "queries": ["one", "two"],
                "result": "no_match",
            },
        },
        "reviews": [],
    }
    return finish(deep_merge(item, changes))


REGISTER = {
    "register_version": 1,
    "synthetic": False,
    "entries": [
        {
            "id": "RR-0001",
            "version": 1,
            "covers_authors": ["author-1"],
            "rights_holder": "The owner",
            "basis": "authored_by_owner",
            "status": "owned",
            "allowed_uses": ["internal evaluation of models"],
            "decided_by": "owner",
            "decided_on": "2026-12-01",
        }
    ],
}


def make_store(tmp_path: Path, synthetic: bool = False, name: str = "store") -> Path:
    root = tmp_path / name
    init_store(root, VERSION, synthetic=synthetic)
    if not synthetic:
        (root / "register" / "rights-register.yaml").write_text(yaml.safe_dump(REGISTER), "utf-8")
    return root


def canary(root: Path) -> str:
    return str(yaml.safe_load((root / "store.yaml").read_text("utf-8"))["canary"])


def write_items(
    root: Path, rel: str, items: list[dict[str, Any]], synthetic: bool = False, **meta: Any
) -> Path:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "meta": {
            "synthetic": synthetic,
            "description": "test family",
            "schema_version": 2,
            "benchmark_version": VERSION,
            "canary": canary(root),
            **meta,
        },
        "items": items,
    }
    path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
    return path
