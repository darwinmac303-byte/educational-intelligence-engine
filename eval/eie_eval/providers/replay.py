"""Replay provider: returns responses saved by an earlier run, without calling a model.

Used to re-score or re-report old runs for free, and to test the pipeline on
recorded responses. Replay costs nothing; the original run's cost stays in its
own results file.
"""

from __future__ import annotations

from pathlib import Path

from eie_eval.providers import ProviderContext
from eie_eval.providers.base import (
    ModelRequest,
    ModelResponse,
    Provider,
    ProviderError,
    ProviderKind,
)
from eie_eval.schema.result import ResultRecord, read_results


class ReplayMissingError(ProviderError):
    kind = "replay_missing"


class ReplayProvider(Provider):
    kind = ProviderKind.REPLAY
    name = "replay"

    def __init__(self, model: str, records: dict[str, ResultRecord]) -> None:
        super().__init__(model)
        self._records = records

    def complete(self, request: ModelRequest) -> ModelResponse:
        record = self._records.get(request.item_id)
        if record is None or record.response is None:
            raise ReplayMissingError(f"no saved response for item {request.item_id}")
        return record.response


def create_replay(context: ProviderContext) -> Provider:
    source = context.options.get("results")
    if not isinstance(source, str) or not source:
        raise ValueError("the replay provider needs options.results (a results.jsonl path)")
    path = Path(source)
    if not path.is_absolute():
        path = context.base_dir / path
    records = {r.item_id: r for r in read_results(path)}
    return ReplayProvider(model=context.model, records=records)
