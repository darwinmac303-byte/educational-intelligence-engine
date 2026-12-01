"""Verifier v0: computational checks that never trust model confidence.

Every check returns one of three outcomes:

* ``verified``: the check passed by computation.
* ``mismatch``: the check found a definite disagreement.
* ``not_checkable``: the check could not decide (unreadable answer, missing
  unit, unsupported question type). This is never counted as verified.

The verifier never executes code or expressions produced by a model: answers
are read by a small whitelisted parser that builds SymPy objects directly.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class VerifierOutcome(StrEnum):
    VERIFIED = "verified"
    MISMATCH = "mismatch"
    NOT_CHECKABLE = "not_checkable"


@dataclass(frozen=True)
class VerifierResult:
    outcome: VerifierOutcome
    check: str
    detail: str = ""


def verified(check: str, detail: str = "") -> VerifierResult:
    return VerifierResult(VerifierOutcome.VERIFIED, check, detail)


def mismatch(check: str, detail: str) -> VerifierResult:
    return VerifierResult(VerifierOutcome.MISMATCH, check, detail)


def not_checkable(check: str, detail: str) -> VerifierResult:
    return VerifierResult(VerifierOutcome.NOT_CHECKABLE, check, detail)
