"""Run a benchmark item set through one provider.

A run is identified by its run hash: the config hash plus the content hashes
of the item, marking and price files and the harness, prompt and scoring
versions. Results go to ``<output_dir>/<run_name>-<hash12>/``:

* ``manifest.json``: what was run and with which inputs.
* ``results.jsonl``: one canonical JSON line per item, appended as it finishes.
* ``status.json``: how the run ended.

A run that stops part way resumes from its results file: finished items are
never sent again. Before every call the spend meter reserves the call's
worst-case cost and refuses it if the cap could be passed.
"""

from __future__ import annotations

import os
import subprocess
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from decimal import Decimal
from pathlib import Path

from eie_eval import HARNESS_VERSION
from eie_eval.config import LoadedConfig
from eie_eval.hashing import canonical_json, sha256_file, sha256_text
from eie_eval.pricing import ZERO_COST, Cost, PriceEntry, PriceTable, SpendCapExceeded, SpendMeter
from eie_eval.prompting import PROMPT_VERSION, SYSTEM_PROMPT, user_prompt
from eie_eval.providers import ProviderContext, create, registration
from eie_eval.providers.base import (
    Message,
    ModelRequest,
    ModelResponse,
    Provider,
    ProviderError,
    ProviderKind,
    ProviderRateLimited,
)
from eie_eval.schema.item import Item, ItemSet, ItemStatus, Split, load_item_set
from eie_eval.schema.result import (
    CostKind,
    CostRecord,
    Outcome,
    ResultRecord,
    VerifierRecord,
    read_results,
    result_line,
)
from eie_eval.scoring import SCORING_VERSION, score_response
from eie_eval.scoring.marking import MarkingBook
from eie_eval.verifier.check import verify_response

COST_KIND = {
    ProviderKind.REAL: CostKind.REAL,
    ProviderKind.MOCK: CostKind.SIMULATED,
    ProviderKind.REPLAY: CostKind.NONE,
}


class RunError(Exception):
    pass


@dataclass(frozen=True)
class PreparedRun:
    loaded: LoadedConfig
    items: tuple[Item, ...]
    item_set: ItemSet
    marking: MarkingBook
    prices: PriceTable | None
    provider_kind: ProviderKind
    run_hash: str
    run_dir: Path
    manifest: dict[str, object]


@dataclass
class RunSummary:
    run_dir: Path
    run_hash: str
    status: str
    items_total: int
    items_done: int
    spent_inr: Decimal
    cost_kind: CostKind
    calls: list[str] = field(default_factory=list)


def _git_state(cwd: Path) -> dict[str, object]:
    try:
        commit = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=cwd, capture_output=True, text=True, check=True
        ).stdout.strip()
        dirty = bool(
            subprocess.run(
                ["git", "status", "--porcelain", "--untracked-files=no"],
                cwd=cwd,
                capture_output=True,
                text=True,
                check=True,
            ).stdout.strip()
        )
    except (OSError, subprocess.CalledProcessError):
        return {"commit": "unknown", "dirty": None}
    return {"commit": commit, "dirty": dirty}


def prepare(loaded: LoadedConfig) -> PreparedRun:
    config = loaded.config
    kind = registration(config.provider.name).kind
    items_path = loaded.resolve(config.items)
    marking_path = loaded.resolve(config.marking)
    item_set = load_item_set(items_path)
    marking = MarkingBook.load(marking_path)

    tracks = set(config.tracks) if config.tracks else None
    items = tuple(
        sorted(
            (i for i in item_set.items if tracks is None or i.track in tracks),
            key=lambda i: i.id,
        )
    )
    if not items:
        raise RunError("no items to run after the track filter")
    calibration = [i.id for i in items if i.split is Split.TRAIN]
    if calibration:
        raise RunError(
            "train-split (calibration) items are never scored; remove: "
            + ", ".join(calibration[:5])
        )
    unfrozen = [i.id for i in items if not i.is_synthetic and i.status is not ItemStatus.FROZEN]
    if unfrozen:
        raise RunError(f"only frozen items may be run; not frozen: {', '.join(unfrozen[:5])}")

    prices: PriceTable | None = None
    prices_input: dict[str, object] | None = None
    if kind is not ProviderKind.REPLAY:
        if config.prices is None:
            raise RunError("a price file is required for this provider")
        prices_path = loaded.resolve(config.prices)
        prices = PriceTable.load(prices_path)
        entry = prices.lookup(config.provider.name, config.provider.model, kind)
        prices_input = {
            "path": config.prices,
            "sha256": sha256_file(prices_path),
            "status": str(entry.status),
            "fx_status": str(prices.file.fx.status),
        }

    inputs: dict[str, dict[str, object] | None] = {
        "items": {
            "path": config.items,
            "sha256": sha256_file(items_path),
            "count": len(items),
            "synthetic": item_set.meta.synthetic,
        },
        "marking": {
            "path": config.marking,
            "sha256": sha256_file(marking_path),
            "synthetic": marking.all_synthetic,
        },
        "prices": prices_input,
    }
    identity = {
        "config_hash": loaded.config_hash,
        "inputs": {k: None if v is None else v["sha256"] for k, v in inputs.items()},
        "harness_version": HARNESS_VERSION,
        "prompt_version": PROMPT_VERSION,
        "scoring_version": SCORING_VERSION,
    }
    run_hash = sha256_text(canonical_json(identity))
    run_dir = loaded.resolve(config.output_dir) / f"{config.run_name}-{run_hash[:12]}"
    manifest: dict[str, object] = {
        "run_name": config.run_name,
        "run_hash": run_hash,
        "config_hash": loaded.config_hash,
        "config": config.model_dump(mode="json"),
        "inputs": inputs,
        "provider": {
            "name": config.provider.name,
            "model": config.provider.model,
            "kind": str(kind),
        },
        "cost_kind": str(COST_KIND[kind]),
        "harness_version": HARNESS_VERSION,
        "prompt_version": PROMPT_VERSION,
        "scoring_version": SCORING_VERSION,
        "git": _git_state(loaded.base_dir),
    }
    return PreparedRun(
        loaded=loaded,
        items=items,
        item_set=item_set,
        marking=marking,
        prices=prices,
        provider_kind=kind,
        run_hash=run_hash,
        run_dir=run_dir,
        manifest=manifest,
    )


def build_request(item: Item, prepared: PreparedRun, attempt: int) -> ModelRequest:
    config = prepared.loaded.config
    return ModelRequest(
        request_id=f"{item.id}#{attempt}",
        item_id=item.id,
        system=SYSTEM_PROMPT,
        messages=(Message(role="user", content=user_prompt(item)),),
        max_output_tokens=config.generation.max_output_tokens,
        temperature=config.generation.temperature,
        seed=config.seed,
    )


def _open_results(run_dir: Path, manifest: dict[str, object]) -> list[ResultRecord]:
    run_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = run_dir / "manifest.json"
    if manifest_path.exists():
        existing = manifest_path.read_text(encoding="utf-8")
        if existing != canonical_json(manifest) + "\n":
            raise RunError(
                f"{manifest_path} differs from this run (code or inputs changed); "
                "start a new run instead of resuming"
            )
    else:
        manifest_path.write_text(canonical_json(manifest) + "\n", encoding="utf-8")
    results_path = run_dir / "results.jsonl"
    if results_path.exists():
        data = results_path.read_bytes()
        if data and not data.endswith(b"\n"):
            # An interrupted write left half a line: drop it so the item reruns.
            with results_path.open("r+b") as handle:
                handle.truncate(data.rfind(b"\n") + 1)
    return read_results(results_path, tolerate_partial_tail=False)


class _Charger:
    """Prices calls and enforces the spend cap."""

    def __init__(self, prepared: PreparedRun, spent: Decimal) -> None:
        config = prepared.loaded.config
        self.batch = config.batch
        self.meter = SpendMeter(config.spend_cap_inr, spent)
        self.table = prepared.prices
        self.entry: PriceEntry | None = None
        if self.table is not None:
            self.entry = self.table.lookup(
                config.provider.name, config.provider.model, prepared.provider_kind
            )

    def reserve(self, provider: Provider, request: ModelRequest) -> Cost:
        if self.table is None or self.entry is None:
            return ZERO_COST
        worst = self.table.worst_case(
            self.entry,
            max_input_tokens=provider.max_input_tokens(request),
            max_output_tokens=request.max_output_tokens,
            batch=self.batch,
        )
        self.meter.reserve(worst.inr)
        return worst

    def settle_response(self, reserved: Cost, response: ModelResponse) -> Cost:
        actual = ZERO_COST
        if self.table is not None and self.entry is not None:
            actual = self.table.cost(self.entry, response.usage, batch=self.batch)
        self.meter.settle(reserved.inr, actual.inr)
        return actual

    def settle_error(self, reserved: Cost, error: ProviderError) -> Cost:
        if self.table is None or self.entry is None:
            actual = ZERO_COST
        elif error.billed_usage is not None:
            actual = self.table.cost(self.entry, error.billed_usage, batch=self.batch)
        elif isinstance(error, ProviderRateLimited):
            actual = ZERO_COST
        else:
            actual = reserved  # unknown billing: assume the worst case
        self.meter.settle(reserved.inr, actual.inr)
        return actual


def _record(
    item: Item,
    prepared: PreparedRun,
    attempts: int,
    cost: Cost,
    response: ModelResponse | None,
    error: ProviderError | None,
) -> ResultRecord:
    config = prepared.loaded.config
    common = {
        "item_id": item.id,
        "track": item.track,
        "subject": item.subject,
        "difficulty": item.difficulty,
        "question_type": item.question_type,
        "provider": config.provider.name,
        "provider_kind": prepared.provider_kind,
        "model": config.provider.model,
        "attempts": attempts,
        "cost": CostRecord(kind=COST_KIND[prepared.provider_kind], usd=cost.usd, inr=cost.inr),
        "scoring_version": SCORING_VERSION,
    }
    if response is None:
        assert error is not None
        return ResultRecord(
            **common,
            status="error",
            error_kind=error.kind,
            outcome=Outcome.ERROR,
            detail=str(error),
        )
    return score_record(item, prepared.marking, response, common)


def score_record(
    item: Item, marking: MarkingBook, response: ModelResponse, common: dict[str, object]
) -> ResultRecord:
    scored = score_response(item, response.text, marking)
    check = verify_response(item, scored.extracted, response.text)
    return ResultRecord(
        **common,
        status="ok",
        response=response,
        parse_status=scored.parse_status,
        extracted_answer=scored.extracted,
        outcome=scored.outcome,
        marks=scored.marks,
        max_marks=scored.max_marks,
        detail=scored.detail,
        verifier=None
        if check is None
        else VerifierRecord(outcome=str(check.outcome), check=check.check, detail=check.detail),
    )


def run(
    loaded: LoadedConfig,
    *,
    stop_after: int | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> RunSummary:
    prepared = prepare(loaded)
    config = loaded.config
    done = _open_results(prepared.run_dir, prepared.manifest)
    done_ids = {r.item_id for r in done}
    spent = sum((r.cost.inr for r in done), Decimal(0))
    charger = _Charger(prepared, spent)

    oracle = (
        {i.id: i for i in prepared.items} if prepared.provider_kind is ProviderKind.MOCK else None
    )
    provider = create(
        config.provider.name,
        ProviderContext(
            model=config.provider.model,
            options=config.provider.options,
            seed=config.seed,
            base_dir=loaded.base_dir,
            oracle=oracle,
        ),
    )
    summary = RunSummary(
        run_dir=prepared.run_dir,
        run_hash=prepared.run_hash,
        status="complete",
        items_total=len(prepared.items),
        items_done=len(done_ids),
        spent_inr=spent,
        cost_kind=COST_KIND[prepared.provider_kind],
    )
    results_path = prepared.run_dir / "results.jsonl"
    new_items = 0
    with results_path.open("a", encoding="utf-8") as out:
        for item in prepared.items:
            if item.id in done_ids:
                continue
            if stop_after is not None and new_items >= stop_after:
                summary.status = "interrupted"
                break
            try:
                record = _run_item(item, prepared, provider, charger, summary, sleep)
            except SpendCapExceeded as exc:
                summary.status = "spend_cap_reached"
                summary.spent_inr = charger.meter.spent_inr
                _write_status(prepared, summary, str(exc))
                return summary
            out.write(result_line(record))
            out.flush()
            os.fsync(out.fileno())
            new_items += 1
            summary.items_done += 1
    summary.spent_inr = charger.meter.spent_inr
    _write_status(prepared, summary, "")
    return summary


def _run_item(
    item: Item,
    prepared: PreparedRun,
    provider: Provider,
    charger: _Charger,
    summary: RunSummary,
    sleep: Callable[[float], None],
) -> ResultRecord:
    config = prepared.loaded.config
    total = ZERO_COST
    attempt = 0
    while True:
        attempt += 1
        request = build_request(item, prepared, attempt)
        reserved = charger.reserve(provider, request)
        summary.calls.append(request.request_id)
        try:
            response = provider.complete(request)
        except ProviderError as error:
            charged = charger.settle_error(reserved, error)
            total = Cost(total.usd + charged.usd, total.inr + charged.inr)
            if error.transient and attempt <= config.max_retries:
                if config.retry_backoff_s:
                    sleep(config.retry_backoff_s * 2 ** (attempt - 1))
                continue
            return _record(item, prepared, attempt, total, None, error)
        charged = charger.settle_response(reserved, response)
        total = Cost(total.usd + charged.usd, total.inr + charged.inr)
        return _record(item, prepared, attempt, total, response, None)


def _write_status(prepared: PreparedRun, summary: RunSummary, reason: str) -> None:
    status = {
        "status": summary.status,
        "reason": reason,
        "items_total": summary.items_total,
        "items_done": summary.items_done,
        "spent_inr": str(summary.spent_inr),
        "cost_kind": str(summary.cost_kind),
    }
    (prepared.run_dir / "status.json").write_text(canonical_json(status) + "\n", encoding="utf-8")


def rescore(loaded: LoadedConfig) -> tuple[Path, list[ResultRecord]]:
    """Re-score saved responses with the current scorers and verifier, for free.

    Refuses if the item or marking files changed since the run.
    """
    prepared = prepare(loaded)
    manifest_path = prepared.run_dir / "manifest.json"
    if not manifest_path.exists():
        raise RunError(f"no run found at {prepared.run_dir}")
    items = {i.id: i for i in prepared.items}
    rescored: list[ResultRecord] = []
    for record in read_results(prepared.run_dir / "results.jsonl"):
        if record.response is None:
            rescored.append(record)
            continue
        common = record.model_dump(
            include={
                "item_id",
                "track",
                "subject",
                "difficulty",
                "question_type",
                "provider",
                "provider_kind",
                "model",
                "attempts",
                "cost",
            }
        )
        common["cost"] = record.cost
        common["scoring_version"] = SCORING_VERSION
        rescored.append(
            score_record(items[record.item_id], prepared.marking, record.response, common)
        )
    out_path = prepared.run_dir / "rescored.jsonl"
    out_path.write_text("".join(result_line(r) for r in rescored), encoding="utf-8")
    return out_path, rescored
