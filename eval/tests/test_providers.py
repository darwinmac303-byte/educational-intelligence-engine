from __future__ import annotations

import ast
import sys
from collections.abc import Iterator
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
import yaml

import eie_eval
from eie_eval import providers
from eie_eval.config import load_config
from eie_eval.providers import ProviderContext, UnknownProviderError, create, register, unregister
from eie_eval.providers.base import (
    ModelRequest,
    ModelResponse,
    Provider,
    ProviderKind,
    StopReason,
    Timing,
    Usage,
)
from eie_eval.providers.mock import MockOptions, MockProvider, render_answer, render_wrong_answer
from eie_eval.providers.replay import ReplayMissingError, ReplayProvider
from eie_eval.runner import build_request, prepare, run
from eie_eval.schema.item import load_item_set
from eie_eval.schema.result import Outcome, read_results
from tests.conftest import ITEMS

ITEM_LIST = load_item_set(ITEMS).items
ORACLE = {i.id: i for i in ITEM_LIST}


def mock(**options: Any) -> MockProvider:
    return MockProvider("mock-model-a", MockOptions(accuracy=0.5, **options), seed=3, oracle=ORACLE)


def request(item_id: str, attempt: int = 1) -> ModelRequest:
    return ModelRequest(
        request_id=f"{item_id}#{attempt}",
        item_id=item_id,
        system="s",
        messages=({"role": "user", "content": "question text"},),  # type: ignore[arg-type]
        max_output_tokens=100,
        temperature=0.0,
    )


def test_mock_is_deterministic_per_request() -> None:
    a, b = mock(), mock()
    for item in ITEM_LIST[:10]:
        assert a.complete(request(item.id)) == b.complete(request(item.id))
    other_seed = MockProvider("mock-model-a", MockOptions(accuracy=0.5), seed=4, oracle=ORACLE)
    texts = {mock().complete(request(i.id)).text for i in ITEM_LIST}
    other = {other_seed.complete(request(i.id)).text for i in ITEM_LIST}
    assert texts != other


def test_mock_failure_injection_rates() -> None:
    provider = mock(timeout_rate=0.3, rate_limit_rate=0.2)
    kinds: dict[str, int] = {}
    for attempt in range(1, 21):
        for item in ITEM_LIST:
            try:
                provider.complete(request(item.id, attempt))
                kinds["ok"] = kinds.get("ok", 0) + 1
            except Exception as exc:
                name = type(exc).__name__
                kinds[name] = kinds.get(name, 0) + 1
    total = sum(kinds.values())
    assert 0.25 < kinds["ProviderTimeout"] / total < 0.35
    assert 0.15 < kinds["ProviderRateLimited"] / total < 0.25


def test_mock_reports_capabilities_and_usage() -> None:
    provider = mock(reasoning_tokens=(10, 20), output_tokens=(5, 5))
    assert provider.capabilities.reasoning and provider.capabilities.seed
    response = provider.complete(request(ITEM_LIST[0].id))
    assert response.usage.output_tokens == 5 and 10 <= response.usage.reasoning_tokens <= 20
    assert (
        response.timing.ttft_ms is not None and response.timing.ttft_ms <= response.timing.total_ms
    )


@pytest.mark.parametrize(
    "options",
    [
        {"accuracy": 1.5},
        {"accuracy": 0.5, "timeout_rate": 0.6, "rate_limit_rate": 0.6},
        {"accuracy": 0.5, "output_tokens": (10, 5)},
        {"accuracy": 0.5, "unknown": 1},
    ],
)
def test_mock_option_validation(options: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        MockOptions.model_validate(options)


def test_wrong_answers_are_never_the_key() -> None:
    import random

    from eie_eval.scoring import score_response
    from eie_eval.scoring.marking import MarkingBook
    from tests.conftest import MARKING

    book = MarkingBook.load(MARKING)
    for seed in range(5):
        rng = random.Random(seed)
        for item in ITEM_LIST:
            right = score_response(item, f"Answer: {render_answer(item, rng)}", book).outcome
            wrong = score_response(item, f"Answer: {render_wrong_answer(item, rng)}", book).outcome
            if item.question_type == "descriptive":
                continue
            assert right is Outcome.CORRECT
            assert wrong is not Outcome.CORRECT


def test_registry_rules() -> None:
    assert {"mock", "replay"} <= set(providers.registered_names())
    with pytest.raises(ValueError, match="already registered"):
        register("mock", ProviderKind.MOCK, lambda ctx: mock())
    with pytest.raises(UnknownProviderError):
        providers.registration("no-such-provider")
    context = ProviderContext(
        model="m", options={"results": "x"}, seed=1, base_dir=Path("."), oracle=ORACLE
    )
    with pytest.raises(ValueError, match="only be given to mock"):
        create("replay", context)
    with pytest.raises(ValueError, match="answer keys"):
        create(
            "mock", ProviderContext(model="m", options={"accuracy": 1}, seed=1, base_dir=Path("."))
        )


def test_registry_rejects_kind_mismatch() -> None:
    register("liar", ProviderKind.REPLAY, lambda ctx: mock())
    try:
        with pytest.raises(ValueError, match="registered as"):
            create("liar", ProviderContext(model="m", options={}, seed=1, base_dir=Path(".")))
    finally:
        unregister("liar")


def test_replay_provider_missing_item() -> None:
    provider = ReplayProvider("m", {})
    with pytest.raises(ReplayMissingError):
        provider.complete(request("anything"))


def test_default_input_token_bound_covers_the_text() -> None:
    req = request(ITEM_LIST[0].id)
    assert mock().max_input_tokens(req) >= len("s" + "question text")


# --- Provider independence --------------------------------------------------


class FoldedReasoningProvider(Provider):
    """A stand-in for a 'real' API whose usage folds reasoning into output.

    The adapter normalises usage (output excludes reasoning) before returning,
    so the runner and scorers need no change. It makes no network call.
    """

    kind = ProviderKind.REAL
    name = "folded"

    def complete(self, request: ModelRequest) -> ModelResponse:
        api_usage = {"prompt": 50, "completion_including_reasoning": 70, "reasoning": 30}
        usage = Usage(
            input_tokens=api_usage["prompt"],
            output_tokens=api_usage["completion_including_reasoning"] - api_usage["reasoning"],
            reasoning_tokens=api_usage["reasoning"],
        )
        return ModelResponse(
            text="Answer: A",
            usage=usage,
            timing=Timing(ttft_ms=None, total_ms=10.0),
            stop_reason=StopReason.END,
            model=self.model,
        )


@pytest.fixture
def folded_provider() -> Iterator[list[ProviderContext]]:
    contexts: list[ProviderContext] = []

    def factory(ctx: ProviderContext) -> Provider:
        contexts.append(ctx)
        return FoldedReasoningProvider(ctx.model)

    register("folded", ProviderKind.REAL, factory)
    yield contexts
    unregister("folded")


def _estimate_prices(tmp_path: Path) -> Path:
    prices = tmp_path / "estimate-prices.yaml"
    prices.write_text(
        yaml.safe_dump({
            "description": "test-only estimate prices for a fake provider",
            "fx": {"inr_per_usd": "88", "source": "test", "as_of": "2026-12-01", "status": "estimate"},
            "models": [{
                "provider": "folded", "model": "f1", "currency": "USD",
                "input_per_mtok": "1", "output_per_mtok": "2", "reasoning_per_mtok": "4",
                "batch_multiplier": "1", "source_url": "test", "as_of": "2026-12-01",
                "status": "estimate",
            }],
        }),
        encoding="utf-8",
    )  # fmt: skip
    return prices


def _folded_config(tmp_path: Path, write_config: Any) -> Path:
    changes = {
        "prices": str(_estimate_prices(tmp_path)),
        "provider": {"name": "folded", "model": "f1"},
        "tracks": ["jee_main"],
    }
    cfg: Path = write_config(changes)
    data = yaml.safe_load(cfg.read_text(encoding="utf-8"))
    data["provider"]["options"] = {}
    cfg.write_text(yaml.safe_dump(data), encoding="utf-8")
    return cfg


def test_second_provider_plugs_in_without_runner_changes(
    tmp_path: Path, write_config: Any, folded_provider: list[ProviderContext]
) -> None:
    summary = run(load_config(_folded_config(tmp_path, write_config)))
    records = read_results(summary.run_dir / "results.jsonl")
    assert len(records) == 12 and {r.cost.kind for r in records} == {"real"}
    assert all(r.response and r.response.usage.reasoning_tokens == 30 for r in records)
    # 50 x $1 + 40 x $2 + 30 x $4 = $250 per million tokens = $0.00025 per call.
    assert {r.cost.usd for r in records} == {Decimal("0.00025000")}
    assert summary.spent_inr == Decimal("0.00025") * 88 * 12
    status = (summary.run_dir / "status.json").read_text(encoding="utf-8")
    assert '"cost_kind": "real"' in status or '"cost_kind":"real"' in status


def test_real_providers_never_receive_answer_keys(
    tmp_path: Path, write_config: Any, folded_provider: list[ProviderContext]
) -> None:
    run(load_config(_folded_config(tmp_path, write_config)))
    assert folded_provider and all(ctx.oracle is None for ctx in folded_provider)


def test_real_provider_refuses_mock_prices(
    write_config: Any, folded_provider: list[ProviderContext]
) -> None:
    cfg = write_config({"provider": {"name": "folded", "model": "mock-model-a"}})
    with pytest.raises(Exception, match="mock"):
        run(load_config(cfg))
    assert folded_provider == []  # refused before the provider was even created


def test_request_does_not_depend_on_the_answer_key(write_config: Any) -> None:
    prepared = prepare(load_config(write_config()))
    by_type: dict[str, list[Any]] = {}
    for item in prepared.items:
        by_type.setdefault(item.question_type, []).append(item)
    for items in by_type.values():
        for item, other in zip(items, items[1:] + items[:1], strict=True):
            swapped = item.model_copy(update={"answer": other.answer, "reviews": []})
            assert build_request(item, prepared, 1) == build_request(swapped, prepared, 1)


ALLOWED_THIRD_PARTY = {"pydantic", "yaml", "numpy", "scipy", "sympy", "pint", "eie_eval"}


def test_core_imports_no_provider_sdk() -> None:
    package = Path(eie_eval.__file__).parent
    for path in package.rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            names: list[str] = []
            if isinstance(node, ast.Import):
                names = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
                names = [node.module]
            for name in names:
                top = name.split(".")[0]
                assert top in sys.stdlib_module_names or top in ALLOWED_THIRD_PARTY, (
                    f"{path.name} imports {name}"
                )
