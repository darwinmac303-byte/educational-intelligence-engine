"""Marking schemes, kept per track.

Schemes are data, read from a YAML file. A track with no scheme cannot be
scored: a scheme is never borrowed from another track. In 0.5-A only
synthetic schemes exist; real schemes, each with its official source, are
added in 0.5-B.
"""

from __future__ import annotations

from decimal import Decimal
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from eie_eval.schema.item import QuestionType, Track
from eie_eval.schema.result import Outcome


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class MarkingRule(_Strict):
    correct: Decimal
    incorrect: Decimal
    unattempted: Decimal
    # "none": a partly correct multi-select answer earns the incorrect marks.
    partial: Literal["none", "per_correct_option"]
    partial_per_option: Decimal | None = None

    @model_validator(mode="after")
    def _partial(self) -> MarkingRule:
        if (self.partial == "per_correct_option") != (self.partial_per_option is not None):
            raise ValueError(
                "partial_per_option is required exactly when partial is per_correct_option"
            )
        return self

    def marks(self, outcome: Outcome, options_chosen: int = 0) -> Decimal | None:
        if outcome is Outcome.CORRECT:
            return self.correct
        if outcome is Outcome.PARTIAL:
            if self.partial_per_option is None:
                return self.incorrect
            return self.partial_per_option * options_chosen
        if outcome is Outcome.INCORRECT:
            return self.incorrect
        if outcome in (Outcome.UNATTEMPTED, Outcome.UNPARSEABLE):
            return self.unattempted
        return None  # needs_human or error: no marks yet


class TrackScheme(_Strict):
    track: Track
    synthetic: bool
    source: str = Field(min_length=1)
    rules: dict[QuestionType, MarkingRule]


class MarkingFile(_Strict):
    description: str
    schemes: tuple[TrackScheme, ...]

    @model_validator(mode="after")
    def _unique(self) -> MarkingFile:
        tracks = [s.track for s in self.schemes]
        if len(set(tracks)) != len(tracks):
            raise ValueError("each track may have one marking scheme")
        return self


class MarkingError(Exception):
    pass


class MarkingBook:
    def __init__(self, marking_file: MarkingFile) -> None:
        self.file = marking_file
        self._schemes = {s.track: s for s in marking_file.schemes}

    @classmethod
    def load(cls, path: Path) -> MarkingBook:
        try:
            raw = yaml.safe_load(path.read_text(encoding="utf-8"))
            return cls(MarkingFile.model_validate(raw))
        except (yaml.YAMLError, ValidationError) as exc:
            raise MarkingError(f"{path}: invalid marking file: {exc}") from exc

    @property
    def all_synthetic(self) -> bool:
        return all(s.synthetic for s in self.file.schemes)

    def rule(self, track: Track, question_type: QuestionType) -> MarkingRule:
        scheme = self._schemes.get(track)
        if scheme is None:
            raise MarkingError(
                f"no marking scheme for track {track}; "
                "schemes are never borrowed from another track"
            )
        rule = scheme.rules.get(question_type)
        if rule is None:
            raise MarkingError(f"track {track} has no marking rule for {question_type}")
        return rule
