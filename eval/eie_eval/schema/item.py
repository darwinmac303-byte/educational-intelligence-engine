"""Benchmark item schema.

Rules enforced here (see ``docs/eval/ITEM_SCHEMA.md``):

* The four tracks are separate values and are never merged.
* ``cbse_class`` and ``language`` must be written explicitly on every item and
  may be ``null``. No default is applied: CBSE class scope (Q2) and benchmark
  language (Q3) are OPEN owner decisions.
* There is no "AI-generated" origin: EIE-Bench items are written by people.
* Synthetic test items must say so in their stem and carry no rights claim.
* An item's author can never be one of its reviewers.
* A frozen item needs two accepting reviews from different reviewers, settled
  rights and a contamination check.
"""

from __future__ import annotations

import datetime as dt
from enum import StrEnum
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

SYNTHETIC_PREFIX = "[SYNTHETIC"


class Track(StrEnum):
    CBSE = "cbse"
    JEE_MAIN = "jee_main"
    JEE_ADVANCED = "jee_advanced"
    NEET = "neet"


class Difficulty(StrEnum):
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"


class QuestionType(StrEnum):
    MCQ_SINGLE = "mcq_single"
    MCQ_MULTI = "mcq_multi"
    NUMERIC = "numeric"
    INTEGER = "integer"
    MATCHING = "matching"
    ASSERTION_REASON = "assertion_reason"
    DESCRIPTIVE = "descriptive"


SINGLE_LABEL_TYPES = frozenset({QuestionType.MCQ_SINGLE, QuestionType.ASSERTION_REASON})
OPTION_TYPES = SINGLE_LABEL_TYPES | {QuestionType.MCQ_MULTI}


class Split(StrEnum):
    DEV = "dev"
    TEST = "test"


class Origin(StrEnum):
    ORIGINAL = "original"
    ADAPTED = "adapted"
    PAST_PAPER = "past_paper"
    SYNTHETIC = "synthetic"


class RightsStatus(StrEnum):
    OWNED = "owned"
    LICENSED = "licensed"
    PUBLIC_DOMAIN = "public_domain"
    PERMISSION_PENDING = "permission_pending"
    UNKNOWN = "unknown"
    NOT_APPLICABLE = "not_applicable"


SETTLED_RIGHTS = frozenset({RightsStatus.OWNED, RightsStatus.LICENSED, RightsStatus.PUBLIC_DOMAIN})


class ContaminationLabel(StrEnum):
    UNCHECKED = "unchecked"
    CLEAN = "clean"
    SUSPECTED = "suspected"
    CONTAMINATED = "contaminated"


class ItemStatus(StrEnum):
    DRAFT = "draft"
    IN_REVIEW = "in_review"
    FROZEN = "frozen"


class ReviewDecision(StrEnum):
    ACCEPT = "accept"
    REVISE = "revise"
    REJECT = "reject"


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Option(_Strict):
    label: str = Field(pattern=r"^[A-Z]$")
    text: str = Field(min_length=1)


class NumericKey(_Strict):
    value: float
    unit: str | None = None
    abs_tol: float | None = Field(default=None, ge=0)
    rel_tol: float | None = Field(default=None, ge=0)
    exact: str | None = None

    @model_validator(mode="after")
    def _needs_tolerance(self) -> NumericKey:
        if self.abs_tol is None and self.rel_tol is None:
            raise ValueError("numeric answers need abs_tol or rel_tol; none is assumed")
        return self


class AnswerKey(_Strict):
    options: tuple[str, ...] | None = None
    numeric: NumericKey | None = None
    integer: int | None = None
    matching: dict[str, str] | None = None
    reference_text: str | None = None


class Provenance(_Strict):
    origin: Origin
    author_id: str = Field(min_length=1)
    created_on: dt.date
    source: str | None = None
    source_url: str | None = None
    notes: str | None = None


class Rights(_Strict):
    status: RightsStatus
    holder: str | None = None
    evidence: str | None = None


class Review(_Strict):
    reviewer_id: str = Field(min_length=1)
    decision: ReviewDecision
    reviewed_on: dt.date
    answer_given: str | None = None
    minutes: float | None = Field(default=None, ge=0)


class Contamination(_Strict):
    label: ContaminationLabel
    checked_on: dt.date | None = None
    method: str | None = None


_ANSWER_FIELD_FOR = {
    QuestionType.MCQ_SINGLE: "options",
    QuestionType.ASSERTION_REASON: "options",
    QuestionType.MCQ_MULTI: "options",
    QuestionType.NUMERIC: "numeric",
    QuestionType.INTEGER: "integer",
    QuestionType.MATCHING: "matching",
    QuestionType.DESCRIPTIVE: "reference_text",
}


class Item(_Strict):
    id: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
    track: Track
    subject: str = Field(min_length=1)
    chapter: str | None = None
    difficulty: Difficulty
    question_type: QuestionType
    stem: str = Field(min_length=1)
    options: tuple[Option, ...] = ()
    answer: AnswerKey
    # Required but nullable: Q2 (CBSE classes) and Q3 (language) are OPEN.
    cbse_class: int | None
    language: str | None = Field(pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
    provenance: Provenance
    rights: Rights
    reviews: tuple[Review, ...] = ()
    split: Split
    contamination: Contamination
    status: ItemStatus
    version: int = Field(default=1, ge=1)

    @model_validator(mode="after")
    def _check(self) -> Item:
        self._check_answer()
        self._check_track_fields()
        self._check_provenance()
        self._check_reviews()
        return self

    def _check_answer(self) -> None:
        qt = self.question_type
        wanted = _ANSWER_FIELD_FOR[qt]
        for name in _ANSWER_FIELD_FOR.values():
            present = getattr(self.answer, name) is not None
            if name == wanted and not present:
                raise ValueError(f"{qt} items need answer.{name}")
            if name != wanted and present:
                raise ValueError(f"answer.{name} is not allowed for {qt} items")
        labels = [o.label for o in self.options]
        if len(set(labels)) != len(labels):
            raise ValueError("option labels must be unique")
        if qt in OPTION_TYPES:
            if len(labels) < 2:
                raise ValueError(f"{qt} items need at least two options")
            chosen = self.answer.options or ()
            if len(set(chosen)) != len(chosen) or not chosen:
                raise ValueError("answer.options must be non-empty and unique")
            if not set(chosen) <= set(labels):
                raise ValueError("answer.options must be labels of this item's options")
            if qt in SINGLE_LABEL_TYPES and len(chosen) != 1:
                raise ValueError(f"{qt} items have exactly one correct option")
        elif labels:
            raise ValueError(f"{qt} items do not take options")
        if qt is QuestionType.MATCHING and len(self.answer.matching or {}) < 2:
            raise ValueError("matching items need at least two pairs")

    def _check_track_fields(self) -> None:
        if self.cbse_class is not None:
            if self.track is not Track.CBSE:
                raise ValueError("cbse_class is only allowed on CBSE items")
            if not 1 <= self.cbse_class <= 12:
                raise ValueError("cbse_class must be between 1 and 12")

    def _check_provenance(self) -> None:
        origin = self.provenance.origin
        if origin is Origin.SYNTHETIC:
            if not self.stem.startswith(SYNTHETIC_PREFIX):
                raise ValueError(f"synthetic items must start their stem with {SYNTHETIC_PREFIX!r}")
            if self.rights.status is not RightsStatus.NOT_APPLICABLE:
                raise ValueError("synthetic items carry rights status not_applicable")
        else:
            if self.stem.startswith(SYNTHETIC_PREFIX):
                raise ValueError("only synthetic items may be labelled synthetic")
            if self.rights.status is RightsStatus.NOT_APPLICABLE:
                raise ValueError("non-synthetic items need a rights status")
        if origin in (Origin.ADAPTED, Origin.PAST_PAPER) and not self.provenance.source:
            raise ValueError(f"{origin} items must record their source")

    def _check_reviews(self) -> None:
        reviewers = [r.reviewer_id for r in self.reviews]
        if self.provenance.author_id in reviewers:
            raise ValueError("an item's author cannot review it")
        if len(set(reviewers)) != len(reviewers):
            raise ValueError("each reviewer may review an item once")
        if self.status is ItemStatus.FROZEN:
            accepts = {r.reviewer_id for r in self.reviews if r.decision is ReviewDecision.ACCEPT}
            if len(accepts) < 2:
                raise ValueError("frozen items need two accepting reviews by different reviewers")
            if self.rights.status not in SETTLED_RIGHTS:
                raise ValueError("frozen items need settled rights")
            if self.contamination.label is ContaminationLabel.UNCHECKED:
                raise ValueError("frozen items need a contamination check")

    @property
    def is_synthetic(self) -> bool:
        return self.provenance.origin is Origin.SYNTHETIC


class ItemSetMeta(_Strict):
    synthetic: bool
    description: str = Field(min_length=1)


class ItemSet(_Strict):
    meta: ItemSetMeta
    items: tuple[Item, ...]


class ItemValidationError(Exception):
    """Raised when an item file fails validation. ``errors`` lists every problem."""

    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors))
        self.errors = errors


def _format_error(where: str, exc: ValidationError) -> list[str]:
    out = []
    for err in exc.errors():
        loc = ".".join(str(p) for p in err["loc"]) or "item"
        out.append(f"{where}: {loc}: {err['msg']}")
    return out


def parse_item_set(raw: Any) -> ItemSet:
    """Validate already-loaded YAML/JSON data, collecting every error."""
    if not isinstance(raw, dict) or "items" not in raw or "meta" not in raw:
        raise ItemValidationError(["file must be a mapping with 'meta' and 'items'"])
    errors: list[str] = []
    try:
        meta = ItemSetMeta.model_validate(raw["meta"])
    except ValidationError as exc:
        errors.extend(_format_error("meta", exc))
        meta = None
    raw_items = raw["items"]
    if not isinstance(raw_items, list):
        raise ItemValidationError([*errors, "'items' must be a list"])
    items: list[Item] = []
    for index, raw_item in enumerate(raw_items):
        ident = raw_item.get("id", f"#{index}") if isinstance(raw_item, dict) else f"#{index}"
        try:
            items.append(Item.model_validate(raw_item))
        except ValidationError as exc:
            errors.extend(_format_error(f"item {ident}", exc))
    seen: set[str] = set()
    for item in items:
        if item.id in seen:
            errors.append(f"item {item.id}: duplicate id")
        seen.add(item.id)
    if meta is not None:
        for item in items:
            if item.is_synthetic != meta.synthetic:
                errors.append(
                    f"item {item.id}: origin does not match meta.synthetic={meta.synthetic}"
                )
    if errors or meta is None:
        raise ItemValidationError(errors)
    return ItemSet(meta=meta, items=tuple(items))


def load_item_set(path: Path) -> ItemSet:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        raise ItemValidationError([f"{path}: not valid YAML: {exc}"]) from exc
    return parse_item_set(raw)
