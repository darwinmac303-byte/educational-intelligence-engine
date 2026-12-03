"""Guards for owner decision B4: real benchmark items never enter this repository.

Every item file in the repository must be synthetic (the only exception is the
blank template, whose fields are ``<...>`` placeholders), and no store canary
may appear anywhere in it: a canary in the repository would mean that a real
store file was copied in.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import yaml

from tests.conftest import EVAL_DIR

REPO = EVAL_DIR.parent
SKIP = {".git", ".venv", "node_modules", "__pycache__", ".mypy_cache", ".ruff_cache", "runs"}
TEMPLATES = EVAL_DIR / "templates"
CANARY = re.compile(r"EIE-BENCH-CANARY [0-9a-f]{8}-[0-9a-f]{4}-")
TEXT = {".yaml", ".yml", ".json", ".md", ".py", ".txt", ".csv", ".ts", ".tsx", ".sql", ".toml"}


def repo_files() -> Iterator[Path]:
    for path in REPO.rglob("*"):
        if path.is_file() and not SKIP.intersection(path.relative_to(REPO).parts):
            yield path


def item_files() -> Iterator[tuple[Path, dict[str, Any]]]:
    for path in repo_files():
        if path.suffix not in {".yaml", ".yml", ".json"}:
            continue
        text = path.read_text(encoding="utf-8")
        try:
            data = json.loads(text) if path.suffix == ".json" else yaml.safe_load(text)
        except (json.JSONDecodeError, yaml.YAMLError):
            continue
        if isinstance(data, dict) and "meta" in data and "items" in data:
            yield path, data


def test_every_item_file_in_the_repository_is_synthetic() -> None:
    found = list(item_files())
    assert found, "expected the synthetic fixtures at least"
    for path, data in found:
        if TEMPLATES in path.parents:
            stems = [str(item.get("stem", "")) for item in data["items"]]
            assert all(s.startswith("<") and s.endswith(">") for s in stems), path
            continue
        assert data["meta"].get("synthetic") is True, path
        for item in data["items"]:
            assert item["provenance"]["origin"] == "synthetic", (path, item.get("id"))
            assert str(item["stem"]).startswith("[SYNTHETIC"), (path, item.get("id"))


def test_no_store_canary_is_in_the_repository() -> None:
    for path in repo_files():
        if path.suffix in TEXT:
            text = path.read_text(encoding="utf-8", errors="replace")
            assert not CANARY.search(text), path


def test_no_store_folder_is_in_the_repository() -> None:
    for path in REPO.rglob("store.yaml"):
        assert SKIP.intersection(path.relative_to(REPO).parts), path
