"""Writing changes back into item files in the private store.

Only ``bench assign-splits --write`` and ``bench freeze --write`` change item
files. The whole file is validated again before it is written, so a change
that breaks a rule is never saved. YAML comments in a rewritten file are not
kept; the store is a version-controlled repository, so commit before writing.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

from eie_eval.schema.item import ItemSet, ItemValidationError, parse_item_set


def update_items(path: Path, changes: dict[str, dict[str, Any]]) -> ItemSet:
    """Apply ``changes`` (item id -> fields) to the file and save it if it stays valid."""
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    found: set[str] = set()
    for raw_item in raw.get("items", []):
        ident = raw_item.get("id") if isinstance(raw_item, dict) else None
        if ident in changes:
            raw_item.update(changes[ident])
            found.add(ident)
    missing = sorted(set(changes) - found)
    if missing:
        raise ItemValidationError([f"{path.name}: no item {i}" for i in missing])
    validated = parse_item_set(raw)
    path.write_text(
        yaml.safe_dump(raw, sort_keys=False, allow_unicode=True, width=100), encoding="utf-8"
    )
    return validated
