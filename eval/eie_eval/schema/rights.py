"""The rights register (kept in the private item store, never in this repository).

Every real item cites a register entry. The register only grows: a change adds
a new version of an entry, and the highest version is the one in force.
"""

from __future__ import annotations

import datetime as dt
from enum import StrEnum
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from eie_eval.schema.item import REGISTER_ID_PATTERN, SHA256_PATTERN, RightsStatus


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Basis(StrEnum):
    AUTHORED_BY_OWNER = "authored_by_owner"
    CONTRIBUTOR_AGREEMENT = "contributor_agreement"
    LICENCE = "licence"
    PUBLIC_DOMAIN = "public_domain"
    SYNTHETIC = "synthetic"  # test fixtures only


class RegisterStatus(StrEnum):
    OWNED = "owned"
    LICENSED = "licensed"
    PUBLIC_DOMAIN = "public_domain"
    PERMISSION_PENDING = "permission_pending"
    REFUSED = "refused"


# The item-side rights status that each register status allows.
ITEM_STATUS_FOR = {
    RegisterStatus.OWNED: RightsStatus.OWNED,
    RegisterStatus.LICENSED: RightsStatus.LICENSED,
    RegisterStatus.PUBLIC_DOMAIN: RightsStatus.PUBLIC_DOMAIN,
    RegisterStatus.PERMISSION_PENDING: RightsStatus.PERMISSION_PENDING,
    RegisterStatus.REFUSED: RightsStatus.UNKNOWN,
}


class RegisterEntry(_Strict):
    id: str = Field(pattern=REGISTER_ID_PATTERN)
    version: int = Field(ge=1)
    covers_authors: tuple[str, ...] = ()  # author ids whose items this entry covers
    covers_sources: tuple[str, ...] = ()  # sources of adapted items (none in the pilot)
    rights_holder: str = Field(min_length=1)
    basis: Basis
    status: RegisterStatus
    evidence: str | None = None  # a path inside the private store
    evidence_sha256: str | None = Field(default=None, pattern=SHA256_PATTERN)
    allowed_uses: tuple[str, ...] = Field(min_length=1)
    conditions: tuple[str, ...] = ()
    third_party_material: tuple[str, ...] = ()
    decided_by: str = Field(min_length=1)
    decided_on: dt.date
    next_check: dt.date | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _check(self) -> RegisterEntry:
        if not self.covers_authors and not self.covers_sources:
            raise ValueError(f"{self.id}: an entry must cover at least one author or source")
        if self.basis is Basis.CONTRIBUTOR_AGREEMENT and not self.evidence:
            raise ValueError(f"{self.id}: a contributor agreement needs its evidence path")
        if self.basis is Basis.LICENCE and not self.evidence:
            raise ValueError(f"{self.id}: a licence needs its evidence path")
        return self


class RightsRegister(_Strict):
    register_version: int = Field(ge=1)
    synthetic: bool
    entries: tuple[RegisterEntry, ...] = ()

    @model_validator(mode="after")
    def _versions(self) -> RightsRegister:
        versions: dict[str, list[int]] = {}
        for entry in self.entries:
            if self.synthetic != (entry.basis is Basis.SYNTHETIC):
                raise ValueError(f"{entry.id}: synthetic basis only in a synthetic register")
            versions.setdefault(entry.id, []).append(entry.version)
        for ident, numbers in versions.items():
            if numbers != list(range(1, len(numbers) + 1)):
                raise ValueError(
                    f"{ident}: versions must run 1, 2, 3 ... in order; entries are never "
                    "edited or removed, a change adds the next version"
                )
        return self

    def current(self, register_id: str) -> RegisterEntry | None:
        found = [e for e in self.entries if e.id == register_id]
        return found[-1] if found else None


class RegisterError(Exception):
    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors))
        self.errors = errors


def parse_register(raw: Any, where: str = "register") -> RightsRegister:
    try:
        return RightsRegister.model_validate(raw)
    except ValidationError as exc:
        raise RegisterError(
            [
                f"{where}: {'.'.join(str(p) for p in e['loc']) or 'file'}: {e['msg']}"
                for e in exc.errors()
            ]
        ) from exc


def load_register(path: Path) -> RightsRegister:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise RegisterError([f"{path}: cannot read ({type(exc).__name__})"]) from exc
    return parse_register(raw, str(path))
