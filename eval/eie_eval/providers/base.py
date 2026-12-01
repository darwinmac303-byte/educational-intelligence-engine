"""Provider-independent request/response types and the provider interface.

The harness core depends only on this module. Real provider adapters (0.5-C)
translate their SDK's request and usage fields into these types, so the
runner, scorers and cost tracking never see a provider SDK.

Token accounting is normalised: ``output_tokens`` counts visible output only,
and ``reasoning_tokens`` is reported separately even if a provider's own API
folds reasoning into its output count.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class ProviderKind(StrEnum):
    REAL = "real"  # a paid model API (none exist in 0.5-A)
    MOCK = "mock"  # simulated model; costs are simulated from mock prices
    REPLAY = "replay"  # replays saved responses; costs nothing


class StopReason(StrEnum):
    END = "end"
    MAX_TOKENS = "max_tokens"
    REFUSAL = "refusal"
    OTHER = "other"


class Usage(_Strict):
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    reasoning_tokens: int = Field(default=0, ge=0)
    cache_read_tokens: int = Field(default=0, ge=0)
    cache_write_tokens: int = Field(default=0, ge=0)


class Timing(_Strict):
    ttft_ms: float | None = Field(default=None, ge=0)
    total_ms: float = Field(ge=0)


class Capabilities(_Strict):
    reasoning: bool = False
    prompt_caching: bool = False
    batch: bool = False
    seed: bool = False


class Message(_Strict):
    role: Literal["user", "assistant"]
    content: str


class ModelRequest(_Strict):
    request_id: str
    item_id: str
    system: str
    messages: tuple[Message, ...]
    max_output_tokens: int = Field(gt=0)
    temperature: float = Field(ge=0)
    seed: int | None = None


class ModelResponse(_Strict):
    text: str
    usage: Usage
    timing: Timing
    stop_reason: StopReason
    model: str


class ProviderError(Exception):
    """A failed call. ``transient`` errors may be retried."""

    kind = "error"
    transient = False

    def __init__(self, message: str, billed_usage: Usage | None = None) -> None:
        super().__init__(message)
        self.billed_usage = billed_usage


class ProviderTimeout(ProviderError):
    kind = "timeout"
    transient = True


class ProviderRateLimited(ProviderError):
    kind = "rate_limited"
    transient = True


class Provider(ABC):
    """One model behind one API. Subclasses must not depend on harness internals."""

    kind: ProviderKind
    name: str

    def __init__(self, model: str) -> None:
        self.model = model

    @property
    def capabilities(self) -> Capabilities:
        return Capabilities()

    @abstractmethod
    def complete(self, request: ModelRequest) -> ModelResponse:
        """Send one request and return the normalised response."""

    def max_input_tokens(self, request: ModelRequest) -> int:
        """An upper bound on the input tokens a request can be billed for.

        Byte-level tokenizers never produce more tokens than UTF-8 bytes, so
        the byte count plus an allowance for chat-template tokens is a safe
        ceiling. Adapters may tighten it.
        """
        text = request.system + "".join(m.content for m in request.messages)
        return len(text.encode("utf-8")) + TEMPLATE_TOKEN_ALLOWANCE * (1 + len(request.messages))


TEMPLATE_TOKEN_ALLOWANCE = 64
