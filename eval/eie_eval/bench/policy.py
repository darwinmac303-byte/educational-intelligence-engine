"""Benchmark policy: the owner's EIE-Bench decisions, checked by ``bench check``.

The policy file is ``eval/policy/eie-bench-v1.yaml``. It records the owner's
decisions of 2026-12-01 (B1 to B12) as rules a tool can apply, so they are not
left to memory.
"""

from __future__ import annotations

from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from eie_eval.schema.item import BenchmarkSet, Origin, Split, Track


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class BenchPolicy(_Strict):
    policy_id: str = Field(min_length=1)
    benchmark_version: str = Field(min_length=1)
    language: str = Field(pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$")  # B1
    cbse_classes: tuple[int, ...] = Field(min_length=1)  # B2
    allowed_origins: tuple[Origin, ...] = Field(min_length=1)  # B3
    allowed_sets: tuple[BenchmarkSet, ...] = Field(min_length=1)  # B6
    media_allowed: bool  # B8
    folder_splits: dict[str, Split]  # B7: store folder -> the only split allowed there
    max_descriptive: dict[Track, int] = Field(default_factory=dict)  # B11
    near_duplicate_threshold: float = Field(gt=0, le=1)  # PROPOSED; tuned on calibration
    require_confirmed_maps: bool
    notes: tuple[str, ...] = ()


class PolicyError(Exception):
    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors))
        self.errors = errors


DEFAULT_POLICY = Path(__file__).resolve().parents[2] / "policy" / "eie-bench-v1.yaml"


def load_policy(path: Path = DEFAULT_POLICY) -> BenchPolicy:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        return BenchPolicy.model_validate(raw)
    except (OSError, yaml.YAMLError) as exc:
        raise PolicyError([f"{path}: cannot read ({type(exc).__name__})"]) from exc
    except ValidationError as exc:
        raise PolicyError(
            [f"{path}: {'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors()]
        ) from exc
