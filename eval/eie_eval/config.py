"""Run configuration (YAML) and its hash.

Relative paths in a config are resolved against the config file's folder.
Nothing that changes results has a hidden default: the spend cap, seed,
provider and generation settings must all be written in the file.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from eie_eval.hashing import canonical_json, sha256_text
from eie_eval.schema.item import Track


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class ProviderConfig(_Strict):
    name: str = Field(min_length=1)
    model: str = Field(min_length=1)
    options: dict[str, Any] = Field(default_factory=dict)


class GenerationConfig(_Strict):
    max_output_tokens: int = Field(gt=0, le=200_000)
    temperature: float = Field(ge=0, le=2)


class RunConfig(_Strict):
    run_name: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,62}$")
    items: str
    marking: str
    prices: str | None = None  # not needed for replay runs
    output_dir: str
    seed: int
    tracks: tuple[Track, ...] | None = None  # None = all four, each reported separately
    provider: ProviderConfig
    generation: GenerationConfig
    batch: bool = False
    spend_cap_inr: Decimal = Field(ge=0)
    max_retries: int = Field(default=2, ge=0, le=10)
    retry_backoff_s: float = Field(default=0.0, ge=0, le=60)
    # PROPOSED rule (AI_ARCHITECTURE.md §3): flag groups with fewer than 30 items.
    small_sample_threshold: int = Field(default=30, ge=1)


class ConfigError(Exception):
    pass


@dataclass(frozen=True)
class LoadedConfig:
    config: RunConfig
    path: Path
    config_hash: str

    @property
    def base_dir(self) -> Path:
        return self.path.parent

    def resolve(self, relative: str) -> Path:
        candidate = Path(relative)
        return candidate if candidate.is_absolute() else (self.base_dir / candidate).resolve()


def config_hash(config: RunConfig) -> str:
    return sha256_text(canonical_json(config.model_dump(mode="json")))


def load_config(path: Path) -> LoadedConfig:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise ConfigError(f"{path}: cannot read config: {exc}") from exc
    try:
        config = RunConfig.model_validate(raw)
    except ValidationError as exc:
        raise ConfigError(f"{path}: invalid config: {exc}") from exc
    return LoadedConfig(config=config, path=path.resolve(), config_hash=config_hash(config))
