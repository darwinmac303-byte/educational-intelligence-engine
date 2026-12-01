"""Provider registry.

0.5-A registers only the mock and replay providers. Real adapters are added in
0.5-C, each in its own module, without changes to the runner or scorers.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any

from eie_eval.providers.base import Provider, ProviderKind

if TYPE_CHECKING:
    from eie_eval.schema.item import Item


@dataclass(frozen=True)
class ProviderContext:
    model: str
    options: Mapping[str, Any]
    seed: int
    base_dir: Path
    # Answer keys are handed only to mock providers, never to real ones.
    oracle: Mapping[str, Item] | None = field(default=None)


Factory = Callable[[ProviderContext], Provider]


@dataclass(frozen=True)
class Registration:
    kind: ProviderKind
    factory: Factory


_REGISTRY: dict[str, Registration] = {}
_builtins_loaded = False


class UnknownProviderError(KeyError):
    pass


def register(name: str, kind: ProviderKind, factory: Factory) -> None:
    _ensure_builtins()
    if name in _REGISTRY:
        raise ValueError(f"provider {name!r} is already registered")
    _REGISTRY[name] = Registration(kind=kind, factory=factory)


def unregister(name: str) -> None:
    _REGISTRY.pop(name, None)


def registration(name: str) -> Registration:
    _ensure_builtins()
    try:
        return _REGISTRY[name]
    except KeyError:
        raise UnknownProviderError(name) from None


def registered_names() -> list[str]:
    _ensure_builtins()
    return sorted(_REGISTRY)


def create(name: str, context: ProviderContext) -> Provider:
    reg = registration(name)
    if reg.kind is not ProviderKind.MOCK and context.oracle is not None:
        raise ValueError("answer keys may only be given to mock providers")
    provider = reg.factory(context)
    if provider.kind is not reg.kind:
        raise ValueError(f"provider {name!r} registered as {reg.kind} but built {provider.kind}")
    return provider


def _ensure_builtins() -> None:
    """Register the built-in providers on first use (avoids import cycles)."""
    global _builtins_loaded  # noqa: PLW0603 - one-time lazy registration flag
    if _builtins_loaded:
        return
    _builtins_loaded = True
    # Imported here, not at the top: these modules import this package's types.
    from eie_eval.providers.mock import create_mock  # noqa: PLC0415
    from eie_eval.providers.replay import create_replay  # noqa: PLC0415

    _REGISTRY["mock"] = Registration(kind=ProviderKind.MOCK, factory=create_mock)
    _REGISTRY["replay"] = Registration(kind=ProviderKind.REPLAY, factory=create_replay)
