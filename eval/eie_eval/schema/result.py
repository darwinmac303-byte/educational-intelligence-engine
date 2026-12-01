"""One result line per item, written as canonical JSON (JSONL)."""

from __future__ import annotations

import json
from decimal import Decimal
from enum import StrEnum
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from eie_eval.hashing import canonical_json
from eie_eval.providers.base import ModelResponse, ProviderKind
from eie_eval.schema.item import Difficulty, QuestionType, Track


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class ParseStatus(StrEnum):
    PARSED = "parsed"
    NO_ANSWER = "no_answer"
    UNPARSEABLE = "unparseable"
    NEEDS_HUMAN = "needs_human"


class Outcome(StrEnum):
    CORRECT = "correct"
    PARTIAL = "partial"
    INCORRECT = "incorrect"
    UNATTEMPTED = "unattempted"
    UNPARSEABLE = "unparseable"
    NEEDS_HUMAN = "needs_human"
    ERROR = "error"


class CostKind(StrEnum):
    REAL = "real"
    SIMULATED = "simulated"  # mock provider priced with mock prices; nothing spent
    NONE = "none"  # replay


class CostRecord(_Strict):
    kind: CostKind
    usd: Decimal = Field(ge=0)
    inr: Decimal = Field(ge=0)


class VerifierRecord(_Strict):
    outcome: str
    check: str
    detail: str


class ResultRecord(_Strict):
    item_id: str
    track: Track
    subject: str
    difficulty: Difficulty
    question_type: QuestionType
    provider: str
    provider_kind: ProviderKind
    model: str
    attempts: int = Field(ge=1)
    status: Literal["ok", "error"]
    error_kind: str | None = None
    response: ModelResponse | None = None
    parse_status: ParseStatus | None = None
    extracted_answer: str | None = None
    outcome: Outcome
    marks: Decimal | None = None
    max_marks: Decimal | None = None
    detail: str = ""
    verifier: VerifierRecord | None = None
    cost: CostRecord
    scoring_version: str


def result_line(record: ResultRecord) -> str:
    return canonical_json(record.model_dump(mode="json")) + "\n"


class ResultsFileError(Exception):
    pass


def read_results(path: Path, *, tolerate_partial_tail: bool = True) -> list[ResultRecord]:
    """Read a results file. A final line without a newline (an interrupted
    write) is ignored when ``tolerate_partial_tail`` is set."""
    if not path.exists():
        return []
    text = path.read_text(encoding="utf-8")
    lines = text.split("\n")
    tail = lines.pop()  # "" when the file ends with a newline
    if tail and not tolerate_partial_tail:
        raise ResultsFileError(f"{path}: last line is incomplete")
    records = []
    for number, line in enumerate(lines, start=1):
        if not line.strip():
            continue
        try:
            records.append(ResultRecord.model_validate(json.loads(line)))
        except (json.JSONDecodeError, ValueError) as exc:
            raise ResultsFileError(f"{path}:{number}: {exc}") from exc
    return records
