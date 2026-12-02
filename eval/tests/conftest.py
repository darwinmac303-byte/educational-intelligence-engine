"""Shared test setup. Every test runs with the network blocked."""

from __future__ import annotations

import copy
import socket
from pathlib import Path
from typing import Any

import pytest
import yaml

EVAL_DIR = Path(__file__).resolve().parents[1]
FIXTURES = EVAL_DIR / "fixtures"
ITEMS = FIXTURES / "synthetic-items.yaml"
MARKING = FIXTURES / "synthetic-marking.yaml"
PRICES = EVAL_DIR / "prices" / "mock-prices.yaml"


class NetworkBlockedError(RuntimeError):
    pass


@pytest.fixture(autouse=True)
def _block_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_args: object, **_kwargs: object) -> None:
        raise NetworkBlockedError("network access is blocked in tests")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(socket.socket, "connect_ex", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)
    monkeypatch.setattr(socket, "getaddrinfo", refuse)


BASE_CONFIG: dict[str, Any] = {
    "run_name": "test-run",
    "items": str(ITEMS),
    "marking": str(MARKING),
    "prices": str(PRICES),
    "output_dir": "runs",
    "seed": 7,
    "tracks": None,
    "provider": {
        "name": "mock",
        "model": "mock-model-a",
        "options": {"accuracy": 0.7, "unparseable_rate": 0.05, "timeout_rate": 0.05},
    },
    "generation": {"max_output_tokens": 512, "temperature": 0.0},
    "batch": False,
    "spend_cap_inr": "100",
    "max_retries": 2,
}


def deep_merge(base: dict[str, Any], changes: dict[str, Any]) -> dict[str, Any]:
    merged = copy.deepcopy(base)
    for key, value in changes.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = deep_merge(merged[key], value)
        else:
            merged[key] = value
    return merged


@pytest.fixture
def write_config(tmp_path: Path) -> Any:
    """Write a run config into ``tmp_path`` (or a sub-folder) and return its path."""

    def _write(changes: dict[str, Any] | None = None, folder: str = "cfg") -> Path:
        data = deep_merge(BASE_CONFIG, changes or {})
        directory = tmp_path / folder
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / "run.yaml"
        path.write_text(yaml.safe_dump(data), encoding="utf-8")
        return path

    return _write


def valid_item(**changes: Any) -> dict[str, Any]:
    """A valid, frozen, non-synthetic schema v2 item (for schema tests only).

    Its syllabus references point at the synthetic test maps."""
    accept = {"decision": "accept", "reviewed_on": "2026-12-01", "answer_given": "B"}
    item: dict[str, Any] = {
        "id": "jm-phy-0001",
        "track": "jee_main",
        "subject": "physics",
        "chapter": None,
        "difficulty": "medium",
        "question_type": "mcq_single",
        "stem": "An original test question written for this unit test.",
        "options": [{"label": "A", "text": "1"}, {"label": "B", "text": "2"}],
        "answer": {"options": ["B"]},
        "cbse_class": None,
        "language": None,
        "provenance": {
            "origin": "original",
            "author_id": "author-1",
            "created_on": "2026-12-01",
            "originality_declaration": True,
            "ai_assistance": "none",
        },
        "rights": {"status": "owned", "register_id": "RR-0001"},
        "reviews": [
            {"reviewer_id": "rev-1", **accept, "answer_matches_key": True},
            {"reviewer_id": "rev-2", **accept, "answer_matches_key": True},
        ],
        "split": "test",
        "contamination": {
            "label": "clean",
            "checked_on": "2026-12-01",
            "method": "unit test",
            "content_hash": "0" * 64,
            "web_check": {
                "checked_by": "author-1",
                "checked_on": "2026-12-01",
                "queries": ["first query", "second query"],
                "result": "no_match",
            },
        },
        "status": "frozen",
        "benchmark_set": "A",
        "family_id": "fam-jm-phy-0001",
        "skill": "conceptual",
        "expected_solve_minutes": 2,
        "reference_solution": "A worked solution written for this unit test.",
        "syllabus_ref": {
            "map_id": "syn-jee_main",
            "unit": "syn-physics-u1",
            "chapter": "syn-physics-c1",
        },
        "pattern_ref": "syn-pat-mcq_single",
        "marking_ref": "syn-mark-all",
    }
    return deep_merge(item, changes)


def meta(synthetic: bool = False, **changes: Any) -> dict[str, Any]:
    """Item-file meta for schema v2."""
    return {"synthetic": synthetic, "description": "test", "schema_version": 2, **changes}
