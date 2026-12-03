"""``bench assign-splits``: the split of every item family, set by the tool.

In the pilot no draw is needed: the split follows the store folder (owner
decision B7). Calibration items are ``train`` and never scored; pilot items
are ``dev``. A family is assigned as a whole, so variants never straddle two
splits. The seeded hold-out of a ``test`` split is 0.5-E work and is not built.
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path
from typing import Any

from eie_eval.bench.check import Placed
from eie_eval.bench.findings import BenchReport, error, now_utc
from eie_eval.bench.policy import BenchPolicy
from eie_eval.bench.rewrite import update_items
from eie_eval.schema.item import Split


def assign_splits(
    placed: list[Placed], policy: BenchPolicy
) -> tuple[dict[str, Split], BenchReport]:
    """Map each family to its split, and report every item whose split differs."""
    folders: dict[str, set[str]] = defaultdict(set)
    for p in placed:
        folders[p.item.family_id].add(p.folder)
    report = BenchReport(kind="splits", created_at=now_utc(), inputs={"policy": policy.policy_id})
    assigned: dict[str, Split] = {}
    for family, found in sorted(folders.items()):
        splits = {policy.folder_splits.get(f) for f in found}
        if len(found) > 1 or None in splits:
            report.findings.append(
                error("family.folder", family, f"family is in folders {', '.join(sorted(found))}")
            )
            continue
        split = splits.pop()
        assert split is not None
        assigned[family] = split
    changes = [
        {"item": p.item.id, "family": p.item.family_id, "from": str(p.item.split), "to": str(s)}
        for p in placed
        if (s := assigned.get(p.item.family_id)) is not None and p.item.split is not s
    ]
    report.counts = {
        "families": len(folders),
        "by split": {str(s): sum(1 for v in assigned.values() if v is s) for s in Split},
        "items to change": len(changes),
    }
    report.tables = {"Items whose split changes": changes}
    return assigned, report


def write_splits(store_root: Path, placed: list[Placed], assigned: dict[str, Split]) -> int:
    """Set the split field in the item files. Returns the number of items changed."""
    by_file: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    for p in placed:
        split = assigned.get(p.item.family_id)
        if split is not None and p.item.split is not split:
            by_file[p.file][p.item.id] = {"split": str(split)}
    for rel, changes in by_file.items():
        update_items(store_root / rel, changes)
    return sum(len(c) for c in by_file.values())
