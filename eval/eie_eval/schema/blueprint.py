"""Coverage blueprints (``eval/blueprints/``).

A blueprint *spec* is the reviewed input: item counts per track and subject,
the difficulty shares, the limits and the seed. ``bench draw-blueprint`` turns
a spec and the syllabus maps into a *blueprint*: per-cell counts, question-type
counts computed from the official patterns, and the seeded chapter draw.
"""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from eie_eval.schema.item import ID_PATTERN, REF_PATTERN, BenchmarkSet, QuestionType, Split, Track


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class DifficultyCounts(_Strict):
    easy: int = Field(ge=0)
    medium: int = Field(ge=0)
    hard: int = Field(ge=0)

    @property
    def total(self) -> int:
        return self.easy + self.medium + self.hard


class DifficultyShares(_Strict):
    easy: float = Field(ge=0, le=1)
    medium: float = Field(ge=0, le=1)
    hard: float = Field(ge=0, le=1)

    @model_validator(mode="after")
    def _sum(self) -> DifficultyShares:
        if abs(self.easy + self.medium + self.hard - 1) > 1e-9:
            raise ValueError("difficulty shares must add up to 1")
        return self


class Limits(_Strict):
    max_per_chapter: int = Field(ge=1)
    max_per_unit: int = Field(ge=1)
    min_per_type: int = Field(ge=1)
    tolerance: int = Field(ge=0)
    # A cap on descriptive items per track, where the owner set one (B11).
    max_descriptive: dict[Track, int] = Field(default_factory=dict)


class TrackSpec(_Strict):
    track: Track
    map_id: str = Field(pattern=REF_PATTERN)
    items: int = Field(ge=1)
    subjects: dict[str, int]
    # Draw only from units of these classes (CBSE; owner decision B2). Empty: all.
    class_levels: tuple[int, ...] = ()

    @model_validator(mode="after")
    def _sum(self) -> TrackSpec:
        if sum(self.subjects.values()) != self.items:
            raise ValueError(f"{self.track}: subject counts must add up to {self.items}")
        if any(n < 1 for n in self.subjects.values()):
            raise ValueError(f"{self.track}: every subject needs at least one item")
        return self


class BlueprintSpec(_Strict):
    blueprint_id: str = Field(pattern=ID_PATTERN)
    benchmark_version: str = Field(min_length=1)
    benchmark_set: BenchmarkSet
    split: Split
    synthetic: bool
    seed: int
    difficulty_shares: DifficultyShares
    limits: Limits
    tracks: tuple[TrackSpec, ...] = Field(min_length=1)
    notes: tuple[str, ...] = ()

    @model_validator(mode="after")
    def _tracks(self) -> BlueprintSpec:
        tracks = [t.track for t in self.tracks]
        if len(set(tracks)) != len(tracks):
            raise ValueError("each track appears once")
        return self


class SubjectPlan(_Strict):
    subject: str = Field(min_length=1)
    items: int = Field(ge=1)
    difficulty: DifficultyCounts
    chapters: tuple[str, ...]  # the seeded draw, one entry per item, sorted

    @model_validator(mode="after")
    def _sum(self) -> SubjectPlan:
        if self.difficulty.total != self.items:
            raise ValueError(f"{self.subject}: difficulty counts must add up to {self.items}")
        if len(self.chapters) != self.items:
            raise ValueError(f"{self.subject}: the chapter draw needs one chapter per item")
        return self


class TrackPlan(_Strict):
    track: Track
    map_id: str = Field(pattern=REF_PATTERN)
    items: int = Field(ge=1)
    difficulty: DifficultyCounts
    subjects: tuple[SubjectPlan, ...] = Field(min_length=1)
    question_types: dict[QuestionType, int]

    @model_validator(mode="after")
    def _sums(self) -> TrackPlan:
        if sum(s.items for s in self.subjects) != self.items:
            raise ValueError(f"{self.track}: subject items must add up to {self.items}")
        if self.difficulty.total != self.items:
            raise ValueError(f"{self.track}: difficulty counts must add up to {self.items}")
        for level in ("easy", "medium", "hard"):
            if sum(getattr(s.difficulty, level) for s in self.subjects) != getattr(
                self.difficulty, level
            ):
                raise ValueError(f"{self.track}: subject {level} counts must match the track")
        if sum(self.question_types.values()) != self.items:
            raise ValueError(f"{self.track}: question-type counts must add up to {self.items}")
        return self


class ChapterSwap(_Strict):
    """A drawn chapter replaced by the author, with the written reason the plan requires."""

    track: Track
    subject: str = Field(min_length=1)
    drawn: str = Field(pattern=REF_PATTERN)
    replacement: str = Field(pattern=REF_PATTERN)
    reason: str = Field(min_length=10)
    recorded_by: str = Field(min_length=1)
    recorded_on: dt.date


class Approval(_Strict):
    approved_by: str = Field(min_length=1)
    approved_on: dt.date


class Blueprint(_Strict):
    blueprint_id: str = Field(pattern=ID_PATTERN)
    benchmark_version: str = Field(min_length=1)
    benchmark_set: BenchmarkSet
    split: Split
    synthetic: bool
    status: Literal["proposed", "approved"]
    approval: Approval | None = None
    seed: int
    limits: Limits
    spec_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    maps: dict[str, str]  # map_id -> sha256 of the map file used
    tracks: tuple[TrackPlan, ...] = Field(min_length=1)
    swaps: tuple[ChapterSwap, ...] = ()
    notes: tuple[str, ...] = ()

    @model_validator(mode="after")
    def _approval(self) -> Blueprint:
        if (self.status == "approved") != (self.approval is not None):
            raise ValueError("an approved blueprint needs its approval, and only then")
        for swap in self.swaps:
            plan = self.track(swap.track)
            subject = (
                next((s for s in plan.subjects if s.subject == swap.subject), None)
                if plan
                else None
            )
            if subject is None or swap.drawn not in subject.chapters:
                raise ValueError(
                    f"swap {swap.drawn} -> {swap.replacement}: the drawn chapter is not in "
                    f"the {swap.track} {swap.subject} draw"
                )
        return self

    def planned_chapters(self, track: Track, subject: str) -> list[str]:
        """The chapter draw for one subject after the recorded swaps."""
        plan = self.track(track)
        found = next((s for s in plan.subjects if s.subject == subject), None) if plan else None
        chapters = list(found.chapters) if found else []
        for swap in self.swaps:
            if swap.track is track and swap.subject == subject and swap.drawn in chapters:
                chapters[chapters.index(swap.drawn)] = swap.replacement
        return sorted(chapters)

    def track(self, track: Track) -> TrackPlan | None:
        return next((t for t in self.tracks if t.track is track), None)


class BlueprintError(Exception):
    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors))
        self.errors = errors


def _load(path: Path, model: type[BlueprintSpec] | type[Blueprint]) -> Any:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise BlueprintError([f"{path}: cannot read ({type(exc).__name__})"]) from exc
    try:
        return model.model_validate(raw)
    except ValidationError as exc:
        raise BlueprintError(
            [
                f"{path}: {'.'.join(str(p) for p in e['loc']) or 'file'}: {e['msg']}"
                for e in exc.errors()
            ]
        ) from exc


def load_spec(path: Path) -> BlueprintSpec:
    spec: BlueprintSpec = _load(path, BlueprintSpec)
    return spec


def load_blueprint(path: Path) -> Blueprint:
    blueprint: Blueprint = _load(path, Blueprint)
    return blueprint
