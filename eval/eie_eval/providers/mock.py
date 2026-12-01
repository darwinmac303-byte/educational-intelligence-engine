"""Seeded mock provider for offline testing.

Every response depends only on (seed, model, request_id), so a run can be
repeated byte for byte and resumed in any order. The mock is given the answer
keys so it can answer correctly with a chosen probability; real providers are
never given answer keys.
"""

from __future__ import annotations

import math
import random
from collections.abc import Mapping

from pydantic import BaseModel, ConfigDict, Field, model_validator

from eie_eval.hashing import stable_int
from eie_eval.providers import ProviderContext
from eie_eval.providers.base import (
    Capabilities,
    ModelRequest,
    ModelResponse,
    Provider,
    ProviderKind,
    ProviderRateLimited,
    ProviderTimeout,
    StopReason,
    Timing,
    Usage,
)
from eie_eval.schema.item import OPTION_TYPES, SINGLE_LABEL_TYPES, Item, QuestionType


class MockOptions(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    accuracy: float = Field(ge=0, le=1)
    unparseable_rate: float = Field(default=0.0, ge=0, le=1)
    timeout_rate: float = Field(default=0.0, ge=0, le=1)
    rate_limit_rate: float = Field(default=0.0, ge=0, le=1)
    latency_ms: float = Field(default=800.0, gt=0)
    latency_jitter_ms: float = Field(default=200.0, ge=0)
    ttft_fraction: float = Field(default=0.3, gt=0, le=1)
    output_tokens: tuple[int, int] = (80, 400)
    reasoning_tokens: tuple[int, int] = (0, 0)

    @model_validator(mode="after")
    def _ranges(self) -> MockOptions:
        if self.timeout_rate + self.rate_limit_rate > 1:
            raise ValueError("timeout_rate + rate_limit_rate must not exceed 1")
        for name in ("output_tokens", "reasoning_tokens"):
            low, high = getattr(self, name)
            if low < 0 or high < low:
                raise ValueError(f"{name} must be a range [low, high] with 0 <= low <= high")
        return self


class MockProvider(Provider):
    kind = ProviderKind.MOCK
    name = "mock"

    def __init__(
        self, model: str, options: MockOptions, seed: int, oracle: Mapping[str, Item]
    ) -> None:
        super().__init__(model)
        self.options = options
        self.seed = seed
        self._oracle = oracle
        self.calls: list[str] = []

    @property
    def capabilities(self) -> Capabilities:
        return Capabilities(reasoning=self.options.reasoning_tokens[1] > 0, seed=True)

    def complete(self, request: ModelRequest) -> ModelResponse:
        self.calls.append(request.request_id)
        opts = self.options
        # Seeded simulation, not security: the same request always gets the same draw.
        rng = random.Random(stable_int(self.seed, self.model, request.request_id))  # noqa: S311
        failure = rng.random()
        if failure < opts.timeout_rate:
            raise ProviderTimeout(f"simulated timeout for {request.request_id}")
        if failure < opts.timeout_rate + opts.rate_limit_rate:
            raise ProviderRateLimited(f"simulated rate limit for {request.request_id}")

        item = self._oracle[request.item_id]
        if rng.random() < opts.unparseable_rate:
            text = "Working: simulated.\nI cannot settle on a final answer."
        else:
            correct = rng.random() < opts.accuracy
            answer = render_answer(item, rng) if correct else render_wrong_answer(item, rng)
            text = f"Working: simulated.\nAnswer: {answer}"

        prompt_chars = len(request.system) + sum(len(m.content) for m in request.messages)
        usage = Usage(
            input_tokens=math.ceil(prompt_chars / 4),
            output_tokens=rng.randint(*opts.output_tokens),
            reasoning_tokens=rng.randint(*opts.reasoning_tokens),
        )
        total = max(1.0, opts.latency_ms + rng.uniform(-1, 1) * opts.latency_jitter_ms)
        timing = Timing(ttft_ms=round(total * opts.ttft_fraction, 3), total_ms=round(total, 3))
        return ModelResponse(
            text=text, usage=usage, timing=timing, stop_reason=StopReason.END, model=self.model
        )


def _format_number(value: float) -> str:
    return f"{value:.6g}"


def render_answer(item: Item, rng: random.Random) -> str:
    """The item's answer key written the way the prompt asks for it."""
    key = item.answer
    qt = item.question_type
    if qt in OPTION_TYPES:
        return ", ".join(sorted(key.options or ()))
    if qt is QuestionType.NUMERIC and key.numeric is not None:
        unit = f" {key.numeric.unit}" if key.numeric.unit else ""
        return _format_number(key.numeric.value) + unit
    if qt is QuestionType.INTEGER:
        return str(key.integer)
    if qt is QuestionType.MATCHING:
        return ", ".join(f"{k}-{v}" for k, v in sorted((key.matching or {}).items()))
    return "A descriptive answer written by the mock provider."


def render_wrong_answer(item: Item, rng: random.Random) -> str:
    """A deliberately wrong answer of the right shape."""
    key = item.answer
    qt = item.question_type
    labels = sorted(o.label for o in item.options)
    if qt in SINGLE_LABEL_TYPES:
        others = [label for label in labels if label not in (key.options or ())]
        return rng.choice(others)
    if qt is QuestionType.MCQ_MULTI:
        chosen = set(key.options or ())
        flip = rng.choice(labels)
        chosen ^= {flip}
        if not chosen:
            chosen = {next(label for label in labels if label != flip)}
        return ", ".join(sorted(chosen))
    if qt is QuestionType.NUMERIC and key.numeric is not None:
        num = key.numeric
        delta = max(1.0, abs(num.value), 10 * (num.abs_tol or 0.0))
        delta = max(delta, 10 * (num.rel_tol or 0.0) * abs(num.value))
        unit = f" {num.unit}" if num.unit else ""
        return _format_number(num.value + delta) + unit
    if qt is QuestionType.INTEGER:
        return str((key.integer or 0) + 1 + rng.randrange(3))
    if qt is QuestionType.MATCHING:
        pairs = sorted((key.matching or {}).items())
        values = [v for _, v in pairs]
        rotated = values[1:] + values[:1]
        if rotated == values:
            rotated[0] = rotated[0] + "X"
        return ", ".join(f"{k}-{v}" for (k, _), v in zip(pairs, rotated, strict=True))
    return "An unrelated descriptive answer written by the mock provider."


def create_mock(context: ProviderContext) -> Provider:
    if context.oracle is None:
        raise ValueError("the mock provider needs the item answer keys")
    return MockProvider(
        model=context.model,
        options=MockOptions.model_validate(dict(context.options)),
        seed=context.seed,
        oracle=context.oracle,
    )
