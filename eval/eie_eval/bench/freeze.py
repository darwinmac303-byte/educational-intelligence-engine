"""``bench freeze``: freeze the items that passed review and write a manifest.

Without ``--write`` this is a dry run: every item marked ready by ``bench
compare`` is rebuilt as a frozen item and validated against every freeze rule
(two accepting blind reviews that match the key, or an independent
adjudicator's accept; settled rights; a contamination check; no unresolved
near-duplicate), and nothing is changed. With ``--write`` the item files are
updated and a manifest of ids, versions and content hashes is written for the
owner to sign. Real items are frozen only in 0.5-C, after the owner approves it.
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict
from pathlib import Path
from typing import Any

import yaml
from pydantic import ValidationError

from eie_eval.bench.check import Placed
from eie_eval.bench.findings import BenchReport, error, now_utc
from eie_eval.bench.review import ItemComparison, NextStep
from eie_eval.bench.rewrite import update_items
from eie_eval.bench.textnorm import content_hash
from eie_eval.hashing import sha256_file
from eie_eval.schema.item import Item, ItemStatus


def _frozen_fields(item: Item, comparison: ItemComparison) -> dict[str, Any]:
    reviews = [r.model_dump(mode="json", exclude_none=True) for r in item.reviews]
    reviews += [r.model_dump(mode="json", exclude_none=True) for r in comparison.reviews]
    return {"reviews": reviews, "status": str(ItemStatus.FROZEN)}


def freeze(
    store_root: Path,
    placed: list[Placed],
    comparisons: list[ItemComparison],
    *,
    write: bool,
    today: dt.date | None = None,
) -> tuple[BenchReport, Path | None]:
    by_id = {p.item.id: p for p in placed}
    report = BenchReport(kind="freeze", created_at=now_utc(), inputs={"write": write})
    ready: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    rows = []
    for comparison in comparisons:
        if comparison.step is not NextStep.READY:
            continue
        p = by_id[comparison.item_id]
        fields = _frozen_fields(p.item, comparison)
        candidate = p.item.model_dump(mode="json")
        candidate.update(fields)
        try:
            frozen = Item.model_validate(candidate)
        except ValidationError as exc:
            report.findings += [
                error("freeze.rule", p.item.id, str(e["msg"]).removeprefix("Value error, "))
                for e in exc.errors()
            ]
            continue
        ready[p.file][p.item.id] = fields
        rows.append(
            {
                "item": frozen.id,
                "version": frozen.version,
                "content_hash": content_hash(frozen),
                "file": p.file,
            }
        )
    report.counts = {"ready": len(rows), "refused": len(report.errors)}
    report.tables = {"Items to freeze" if not write else "Frozen items": rows}
    if not write or not rows:
        return report, None
    for rel, changes in ready.items():
        update_items(store_root / rel, changes)
    for row in rows:
        row["file_sha256"] = sha256_file(store_root / str(row["file"]))
    today = today or dt.date.today()
    manifest = {
        "manifest": "EIE-Bench freeze manifest",
        "created_at": report.created_at,
        "items": rows,
        "signed_by": None,  # the owner signs by filling in these two fields and committing
        "signed_on": None,
    }
    path = store_root / "manifests" / f"freeze-{today.isoformat()}-{len(rows)}-items.yaml"
    n = 1
    while path.exists():
        n += 1
        path = path.with_name(f"freeze-{today.isoformat()}-{len(rows)}-items-{n}.yaml")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8")
    return report, path
