"""Syllabus and exam-pattern maps (``eval/syllabus/``).

A map records, for one track and one exam cycle, the official structure that
items are classified against: subjects, units, chapters and topics, plus the
question styles, marking schemes and answer formats the official documents
describe. Every entry points to the official source document it came from.
Real maps are built only from official documents, never from memory
(``PRODUCT_SPECIFICATION.md`` §3), and each source records its file SHA-256.
"""

from __future__ import annotations

import datetime as dt
import hashlib
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from eie_eval.schema.item import REF_PATTERN, SHA256_PATTERN, QuestionType, Track


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class SourceDoc(_Strict):
    id: str = Field(pattern=REF_PATTERN)
    title: str = Field(min_length=1)
    publisher: str = Field(min_length=1)
    exam_cycle: str = Field(min_length=1)
    received_via: Literal["direct_download", "owner_upload", "synthetic"]
    url: str | None = None
    retrieved_on: dt.date | None = None
    sha256: str | None = Field(default=None, pattern=SHA256_PATTERN)
    size_bytes: int | None = Field(default=None, ge=1)
    pages: int | None = Field(default=None, ge=1)
    notes: str | None = None


class SourceLoc(_Strict):
    source: str = Field(pattern=REF_PATTERN)
    page: int | None = Field(default=None, ge=1)
    section: str | None = None


class Topic(_Strict):
    id: str = Field(pattern=REF_PATTERN)
    text: str = Field(min_length=1)


class Chapter(_Strict):
    id: str = Field(pattern=REF_PATTERN)
    name: str = Field(min_length=1)
    source: SourceLoc
    topics: tuple[Topic, ...] = ()
    # An official weighting, only where an official document states one.
    weight: float | None = Field(default=None, gt=0)


class Unit(_Strict):
    id: str = Field(pattern=REF_PATTERN)
    name: str = Field(min_length=1)
    source: SourceLoc
    chapters: tuple[Chapter, ...] = Field(min_length=1)
    class_level: int | None = Field(default=None, ge=1, le=12)


class Subject(_Strict):
    id: str = Field(pattern=REF_PATTERN)
    name: str = Field(min_length=1)
    units: tuple[Unit, ...] = Field(min_length=1)


class PatternEntry(_Strict):
    """A question style the official pattern uses."""

    id: str = Field(pattern=REF_PATTERN)
    question_type: QuestionType
    description: str = Field(min_length=1)
    source: SourceLoc
    # The number of questions of this style in one official paper, where stated.
    # Used only to compute the blueprint's question-type proportions.
    count_in_paper: int | None = Field(default=None, ge=0)
    # The subjects this entry applies to, where the official pattern differs by
    # subject (as CBSE sample papers do). Empty means every subject in the map.
    subjects: tuple[str, ...] = ()


class MarkingScheme(_Strict):
    id: str = Field(pattern=REF_PATTERN)
    applies_to: tuple[QuestionType, ...] = Field(min_length=1)
    description: str = Field(min_length=1)
    source: SourceLoc
    correct: float | None = None
    incorrect: float | None = None
    unanswered: float | None = None
    partial_rule: str | None = None


class AnswerFormat(_Strict):
    id: str = Field(pattern=REF_PATTERN)
    applies_to: tuple[QuestionType, ...] = Field(min_length=1)
    description: str = Field(min_length=1)
    source: SourceLoc


class MapConfirmation(_Strict):
    confirmed_by: str = Field(min_length=1)
    confirmed_on: dt.date


class SyllabusMap(_Strict):
    map_id: str = Field(pattern=REF_PATTERN)
    track: Track
    exam_cycle: str = Field(min_length=1)
    synthetic: bool
    description: str = Field(min_length=1)
    status: Literal["draft", "confirmed"]
    confirmation: MapConfirmation | None = None
    sources: tuple[SourceDoc, ...] = Field(min_length=1)
    subjects: tuple[Subject, ...] = Field(min_length=1)
    patterns: tuple[PatternEntry, ...] = ()
    marking: tuple[MarkingScheme, ...] = ()
    answer_formats: tuple[AnswerFormat, ...] = ()
    notes: tuple[str, ...] = ()

    @model_validator(mode="after")
    def _check(self) -> SyllabusMap:
        if self.status == "confirmed" and self.confirmation is None:
            raise ValueError("a confirmed map needs confirmation (who and when)")
        if self.status == "draft" and self.confirmation is not None:
            raise ValueError("a draft map cannot carry a confirmation")
        for doc in self.sources:
            if self.synthetic:
                if doc.received_via != "synthetic" or doc.url or doc.sha256:
                    raise ValueError("synthetic maps cite only synthetic sources, with no URL")
            elif doc.received_via == "synthetic":
                raise ValueError(f"source {doc.id}: real maps cannot cite synthetic sources")
            elif not (doc.url and doc.sha256 and doc.retrieved_on):
                raise ValueError(f"source {doc.id}: real sources need url, sha256 and retrieved_on")
        _unique("source", [d.id for d in self.sources])
        _unique("subject", [s.id for s in self.subjects])
        units = [u for s in self.subjects for u in s.units]
        chapters = [c for u in units for c in u.chapters]
        _unique("unit", [u.id for u in units])
        _unique("chapter", [c.id for c in chapters])
        for chapter in chapters:
            _unique(f"topic in {chapter.id}", [t.id for t in chapter.topics])
        _unique("pattern", [p.id for p in self.patterns])
        _unique("marking scheme", [m.id for m in self.marking])
        _unique("answer format", [a.id for a in self.answer_formats])
        known = {d.id for d in self.sources}
        locs = (
            [u.source for u in units]
            + [c.source for c in chapters]
            + [p.source for p in self.patterns]
            + [m.source for m in self.marking]
            + [a.source for a in self.answer_formats]
        )
        for loc in locs:
            if loc.source not in known:
                raise ValueError(f"source {loc.source!r} is cited but not listed in sources")
        subject_ids = {s.id for s in self.subjects}
        for pattern in self.patterns:
            for subject in pattern.subjects:
                if subject not in subject_ids:
                    raise ValueError(f"pattern {pattern.id}: unknown subject {subject!r}")
        return self

    def index(self) -> MapIndex:
        chapters: dict[str, ChapterPlace] = {}
        for subject in self.subjects:
            for unit in subject.units:
                for chapter in unit.chapters:
                    chapters[chapter.id] = ChapterPlace(subject.id, unit, chapter)
        return MapIndex(self, chapters)


@dataclass(frozen=True)
class ChapterPlace:
    subject: str
    unit: Unit
    chapter: Chapter


@dataclass(frozen=True)
class MapIndex:
    map: SyllabusMap
    chapters: dict[str, ChapterPlace]

    def subject_chapters(self, subject: str) -> list[ChapterPlace]:
        return [p for p in self.chapters.values() if p.subject == subject]

    def pattern(self, pattern_id: str) -> PatternEntry | None:
        return next((p for p in self.map.patterns if p.id == pattern_id), None)

    def marking(self, marking_id: str) -> MarkingScheme | None:
        return next((m for m in self.map.marking if m.id == marking_id), None)

    def answer_format(self, format_id: str) -> AnswerFormat | None:
        return next((a for a in self.map.answer_formats if a.id == format_id), None)


def _unique(kind: str, ids: list[str]) -> None:
    seen: set[str] = set()
    for ident in ids:
        if ident in seen:
            raise ValueError(f"duplicate {kind} id {ident!r}")
        seen.add(ident)


class MapError(Exception):
    """A syllabus map file is missing or invalid. ``errors`` lists every problem."""

    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors))
        self.errors = errors


def parse_map(raw: Any, where: str = "map") -> SyllabusMap:
    try:
        return SyllabusMap.model_validate(raw)
    except ValidationError as exc:
        errors = []
        for err in exc.errors():
            loc = ".".join(str(p) for p in err["loc"]) or "map"
            errors.append(f"{where}: {loc}: {err['msg']}")
        raise MapError(errors) from exc


def load_map(path: Path) -> SyllabusMap:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise MapError([f"{path}: cannot read map ({type(exc).__name__})"]) from exc
    return parse_map(raw, str(path))


@dataclass(frozen=True)
class MapSet:
    """The maps in one folder, with the SHA-256 of each map file."""

    maps: dict[str, SyllabusMap]
    hashes: dict[str, str]

    def index(self, map_id: str) -> MapIndex | None:
        found = self.maps.get(map_id)
        return found.index() if found else None


def load_maps(directory: Path) -> MapSet:
    """Load every ``*.yaml`` map in ``directory``. Map ids must be unique."""
    maps: dict[str, SyllabusMap] = {}
    hashes: dict[str, str] = {}
    errors: list[str] = []
    if not directory.is_dir():
        raise MapError([f"{directory}: no such folder"])
    for path in sorted(directory.glob("*.yaml")):
        try:
            loaded = load_map(path)
        except MapError as exc:
            errors.extend(exc.errors)
            continue
        if loaded.map_id in maps:
            errors.append(f"{path}: duplicate map_id {loaded.map_id!r}")
        maps[loaded.map_id] = loaded
        hashes[loaded.map_id] = hashlib.sha256(path.read_bytes()).hexdigest()
    if errors:
        raise MapError(errors)
    return MapSet(maps, hashes)
