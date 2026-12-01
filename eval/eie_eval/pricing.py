"""Price table, cost calculation and the spend meter.

Every price records where it came from, when, and whether it is an estimate,
verified, or a mock price. Mock prices exist only to test the cost path; they
are refused for any real provider, and real prices are refused for the mock.
Costs use ``Decimal`` so hand-worked test cases match exactly.

The spend meter reserves the worst-case cost of a call before it is made and
refuses the call if that could take total spend past the cap.
"""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass
from decimal import Decimal
from enum import StrEnum
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from eie_eval.providers.base import ProviderKind, Usage

MILLION = Decimal(1_000_000)
USD_PLACES = Decimal("0.00000001")
INR_PLACES = Decimal("0.000001")


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class PriceStatus(StrEnum):
    MOCK = "mock"
    ESTIMATE = "estimate"
    VERIFIED = "verified"


class FxRate(_Strict):
    inr_per_usd: Decimal = Field(gt=0)
    source: str = Field(min_length=1)
    as_of: dt.date
    status: PriceStatus


class PriceEntry(_Strict):
    provider: str
    model: str
    currency: Literal["USD"]
    input_per_mtok: Decimal = Field(ge=0)
    output_per_mtok: Decimal = Field(ge=0)
    # ``None`` = reasoning tokens are billed at the output rate (stated, not assumed).
    reasoning_per_mtok: Decimal | None = Field(default=None, ge=0)
    # ``None`` = no cache price known; usage with cache tokens then cannot be priced.
    cache_read_per_mtok: Decimal | None = Field(default=None, ge=0)
    cache_write_per_mtok: Decimal | None = Field(default=None, ge=0)
    batch_multiplier: Decimal = Field(gt=0, le=1)
    source_url: str = Field(min_length=1)
    as_of: dt.date
    status: PriceStatus

    @property
    def reasoning_rate(self) -> Decimal:
        return self.output_per_mtok if self.reasoning_per_mtok is None else self.reasoning_per_mtok


class PriceFile(_Strict):
    description: str
    fx: FxRate
    models: tuple[PriceEntry, ...]

    @model_validator(mode="after")
    def _unique(self) -> PriceFile:
        keys = [(m.provider, m.model) for m in self.models]
        if len(set(keys)) != len(keys):
            raise ValueError("each (provider, model) may appear once")
        return self


class PricingError(Exception):
    pass


class SpendCapExceeded(PricingError):
    pass


@dataclass(frozen=True)
class Cost:
    usd: Decimal
    inr: Decimal


ZERO_COST = Cost(Decimal(0), Decimal(0))


class PriceTable:
    def __init__(self, price_file: PriceFile) -> None:
        self.file = price_file
        self._entries = {(m.provider, m.model): m for m in price_file.models}

    @classmethod
    def load(cls, path: Path) -> PriceTable:
        try:
            raw = yaml.safe_load(path.read_text(encoding="utf-8"))
            return cls(PriceFile.model_validate(raw))
        except (yaml.YAMLError, ValidationError) as exc:
            raise PricingError(f"{path}: invalid price file: {exc}") from exc

    def lookup(self, provider: str, model: str, kind: ProviderKind) -> PriceEntry:
        if kind is ProviderKind.REPLAY:
            raise PricingError("replay runs are not priced")
        entry = self._entries.get((provider, model))
        if entry is None:
            raise PricingError(f"no price for {provider}/{model}; nothing is assumed")
        if kind is ProviderKind.REAL:
            if entry.status is PriceStatus.MOCK:
                raise PricingError(f"mock price refused for real provider {provider}/{model}")
            if self.file.fx.status is PriceStatus.MOCK:
                raise PricingError("mock exchange rate refused for a real provider")
        if kind is ProviderKind.MOCK and entry.status is not PriceStatus.MOCK:
            raise PricingError(f"mock provider {provider}/{model} must use a mock price")
        return entry

    def cost(self, entry: PriceEntry, usage: Usage, *, batch: bool) -> Cost:
        parts = [
            Decimal(usage.input_tokens) * entry.input_per_mtok,
            Decimal(usage.output_tokens) * entry.output_per_mtok,
            Decimal(usage.reasoning_tokens) * entry.reasoning_rate,
        ]
        for tokens, rate, label in (
            (usage.cache_read_tokens, entry.cache_read_per_mtok, "cache read"),
            (usage.cache_write_tokens, entry.cache_write_per_mtok, "cache write"),
        ):
            if tokens:
                if rate is None:
                    raise PricingError(f"{label} tokens used but no {label} price is recorded")
                parts.append(Decimal(tokens) * rate)
        usd = sum(parts, Decimal(0)) / MILLION
        if batch:
            usd *= entry.batch_multiplier
        return self._to_cost(usd)

    def worst_case(
        self, entry: PriceEntry, *, max_input_tokens: int, max_output_tokens: int, batch: bool
    ) -> Cost:
        """The most a call can cost: every input token at the dearest input
        rate and every output token at the dearest output or reasoning rate."""
        input_rates = [entry.input_per_mtok]
        input_rates += [r for r in (entry.cache_write_per_mtok, entry.cache_read_per_mtok) if r]
        output_rate = max(entry.output_per_mtok, entry.reasoning_rate)
        usd = (
            Decimal(max_input_tokens) * max(input_rates) + Decimal(max_output_tokens) * output_rate
        ) / MILLION
        if batch:
            usd *= entry.batch_multiplier
        return self._to_cost(usd)

    def _to_cost(self, usd: Decimal) -> Cost:
        inr = usd * self.file.fx.inr_per_usd
        return Cost(usd=usd.quantize(USD_PLACES), inr=inr.quantize(INR_PLACES))


class SpendMeter:
    """Tracks spend against a cap. Reserve before a call, settle after it."""

    def __init__(self, cap_inr: Decimal, spent_inr: Decimal = Decimal(0)) -> None:
        if cap_inr < 0:
            raise PricingError("spend cap cannot be negative")
        self.cap_inr = cap_inr
        self.spent_inr = spent_inr
        self._reserved = Decimal(0)

    @property
    def remaining_inr(self) -> Decimal:
        return self.cap_inr - self.spent_inr - self._reserved

    def reserve(self, amount_inr: Decimal) -> Decimal:
        if amount_inr < 0:
            raise PricingError("reservation cannot be negative")
        if self.spent_inr + self._reserved + amount_inr > self.cap_inr:
            raise SpendCapExceeded(
                f"call could cost up to ₹{amount_inr}; only ₹{self.remaining_inr} "
                f"left under the ₹{self.cap_inr} cap"
            )
        self._reserved += amount_inr
        return amount_inr

    def settle(self, reserved_inr: Decimal, actual_inr: Decimal) -> None:
        """Replace a reservation with the actual charge."""
        self._reserved -= reserved_inr
        self.spent_inr += actual_inr
        if actual_inr > reserved_inr:
            raise SpendCapExceeded(
                f"actual charge ₹{actual_inr} exceeded its reservation ₹{reserved_inr}; "
                "run stopped for safety"
            )
