"""Normalised item text, content hashes and near-duplicate similarity.

Uses only the Python standard library: no embedding model and no search API.
"""

from __future__ import annotations

import re
import unicodedata

from eie_eval.hashing import sha256_text
from eie_eval.schema.item import Item

_LATEX_COMMAND = re.compile(r"\\(?:left|right|displaystyle|textstyle|mathrm|text|,|;|!|quad|qquad)")
_LATEX_MARKUP = re.compile(r"\\[\(\)\[\]]|[${}]")
_SPACE = re.compile(r"\s+")
SHINGLE = 5


def normalise(text: str) -> str:
    """Lower-case, Unicode-normalised text with LaTeX markup and spacing removed."""
    text = unicodedata.normalize("NFKC", text)
    text = _LATEX_COMMAND.sub(" ", text)
    text = _LATEX_MARKUP.sub(" ", text)
    return _SPACE.sub(" ", text).strip().lower()


def content_text(item: Item) -> str:
    """The question as a student sees it: stem, options and matching lists."""
    parts = [item.stem]
    parts += [f"{o.label} {o.text}" for o in sorted(item.options, key=lambda o: o.label)]
    if item.match_lists is not None:
        parts += [f"{e.label} {e.text}" for e in item.match_lists.left]
        parts += [f"{e.label} {e.text}" for e in item.match_lists.right]
    return normalise("\n".join(parts))


def content_hash(item: Item) -> str:
    return sha256_text(content_text(item))


def shingles(text: str, size: int = SHINGLE) -> frozenset[str]:
    if len(text) <= size:
        return frozenset({text}) if text else frozenset()
    return frozenset(text[i : i + size] for i in range(len(text) - size + 1))


def similarity(a: frozenset[str], b: frozenset[str]) -> float:
    """Jaccard similarity of two shingle sets, from 0 (nothing shared) to 1."""
    if not a and not b:
        return 1.0
    return len(a & b) / len(a | b)
