from __future__ import annotations

import datetime as dt
from decimal import Decimal
from pathlib import Path

import pytest

from eie_eval.pricing import (
    FxRate,
    PriceEntry,
    PriceFile,
    PriceStatus,
    PriceTable,
    PricingError,
    SpendCapExceeded,
    SpendMeter,
)
from eie_eval.providers.base import ProviderKind, Usage
from tests.conftest import PRICES

D = Decimal


def entry(**changes: object) -> PriceEntry:
    data: dict[str, object] = {
        "provider": "acme",
        "model": "m1",
        "currency": "USD",
        "input_per_mtok": D("2"),
        "output_per_mtok": D("10"),
        "reasoning_per_mtok": None,
        "cache_read_per_mtok": D("0.2"),
        "cache_write_per_mtok": D("2.5"),
        "batch_multiplier": D("0.5"),
        "source_url": "https://example.invalid/prices",
        "as_of": dt.date(2026, 12, 1),
        "status": PriceStatus.ESTIMATE,
    }
    data.update(changes)
    return PriceEntry.model_validate(data)


def table(*entries: PriceEntry, fx_status: PriceStatus = PriceStatus.ESTIMATE) -> PriceTable:
    fx = FxRate(inr_per_usd=D("88"), source="test", as_of=dt.date(2026, 12, 1), status=fx_status)
    return PriceTable(PriceFile(description="test", fx=fx, models=entries))


def test_cost_matches_hand_calculation() -> None:
    # 1,000 in x $2 + 500 out x $10 + 200 reasoning x $10 (output rate) + 300 cache read x $0.2
    # + 100 cache write x $2.5 = 2,000 + 5,000 + 2,000 + 60 + 250 = 9,310 per million = $0.00931
    t = table(entry())
    usage = Usage(input_tokens=1000, output_tokens=500, reasoning_tokens=200,
                  cache_read_tokens=300, cache_write_tokens=100)  # fmt: skip
    cost = t.cost(t.file.models[0], usage, batch=False)
    assert cost.usd == D("0.00931000")
    assert cost.inr == D("0.819280")  # 0.00931 x 88
    batched = t.cost(t.file.models[0], usage, batch=True)
    assert batched.usd == D("0.00465500")
    assert batched.inr == D("0.409640")


def test_separate_reasoning_rate() -> None:
    t = table(entry(reasoning_per_mtok=D("20")))
    cost = t.cost(
        t.file.models[0],
        Usage(input_tokens=0, output_tokens=0, reasoning_tokens=1_000_000),
        batch=False,
    )
    assert cost.usd == D("20.00000000")


def test_cache_tokens_without_cache_price_are_refused() -> None:
    t = table(entry(cache_read_per_mtok=None))
    with pytest.raises(PricingError, match="cache read"):
        t.cost(
            t.file.models[0],
            Usage(input_tokens=1, output_tokens=1, cache_read_tokens=5),
            batch=False,
        )


def test_worst_case_uses_dearest_rates() -> None:
    t = table(entry(reasoning_per_mtok=D("12")))
    worst = t.worst_case(
        t.file.models[0], max_input_tokens=1_000_000, max_output_tokens=1_000_000, batch=False
    )
    assert worst.usd == D("14.50000000")  # 2.5 (cache write) + 12 (reasoning)
    halved = t.worst_case(
        t.file.models[0], max_input_tokens=1_000_000, max_output_tokens=1_000_000, batch=True
    )
    assert halved.usd == D("7.25000000")


def test_lookup_rules() -> None:
    real = entry()
    mock = entry(provider="mock", model="mm", status=PriceStatus.MOCK)
    t = table(real, mock)
    assert t.lookup("acme", "m1", ProviderKind.REAL) is real
    assert t.lookup("mock", "mm", ProviderKind.MOCK) is mock
    with pytest.raises(PricingError, match="no price"):
        t.lookup("acme", "unknown", ProviderKind.REAL)
    with pytest.raises(PricingError, match="must use a mock price"):
        t.lookup("acme", "m1", ProviderKind.MOCK)
    with pytest.raises(PricingError, match="not priced"):
        t.lookup("acme", "m1", ProviderKind.REPLAY)


def test_mock_price_refused_for_real_provider() -> None:
    t = table(entry(status=PriceStatus.MOCK))
    with pytest.raises(PricingError, match="mock price refused"):
        t.lookup("acme", "m1", ProviderKind.REAL)


def test_mock_exchange_rate_refused_for_real_provider() -> None:
    t = table(entry(status=PriceStatus.VERIFIED), fx_status=PriceStatus.MOCK)
    with pytest.raises(PricingError, match="exchange rate"):
        t.lookup("acme", "m1", ProviderKind.REAL)


def test_duplicate_price_entries_rejected() -> None:
    with pytest.raises(ValueError, match="once"):
        table(entry(), entry())


def test_mock_price_file_loads_and_is_all_mock() -> None:
    t = PriceTable.load(PRICES)
    assert t.file.fx.status is PriceStatus.MOCK
    assert all(m.status is PriceStatus.MOCK for m in t.file.models)


def test_invalid_price_file(tmp_path: Path) -> None:
    path = tmp_path / "prices.yaml"
    path.write_text("description: x\nmodels: []\n", encoding="utf-8")
    with pytest.raises(PricingError, match="invalid price file"):
        PriceTable.load(path)


def test_spend_meter_stops_before_the_cap() -> None:
    meter = SpendMeter(D("10"))
    held = meter.reserve(D("6"))
    meter.settle(held, D("5"))
    assert meter.spent_inr == D("5")
    assert meter.remaining_inr == D("5")
    held = meter.reserve(D("5"))  # exactly reaches the cap: allowed
    meter.settle(held, D("0"))
    with pytest.raises(SpendCapExceeded):
        meter.reserve(D("5.000001"))
    assert meter.spent_inr == D("5")


def test_zero_cap_refuses_any_paid_call() -> None:
    meter = SpendMeter(D("0"))
    meter.settle(meter.reserve(D("0")), D("0"))
    with pytest.raises(SpendCapExceeded):
        meter.reserve(D("0.000001"))


def test_spend_meter_rejects_bad_values() -> None:
    with pytest.raises(PricingError):
        SpendMeter(D("-1"))
    with pytest.raises(PricingError):
        SpendMeter(D("1")).reserve(D("-1"))


def test_charge_above_reservation_stops() -> None:
    meter = SpendMeter(D("10"))
    held = meter.reserve(D("1"))
    with pytest.raises(SpendCapExceeded, match="exceeded its reservation"):
        meter.settle(held, D("2"))
