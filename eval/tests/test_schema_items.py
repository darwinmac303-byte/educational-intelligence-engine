from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml
from pydantic import ValidationError

from eie_eval.schema.item import (
    Item,
    ItemValidationError,
    NumericKey,
    Track,
    load_item_set,
    parse_item_set,
)
from tests.conftest import ITEMS, valid_item


def test_synthetic_fixture_is_valid_and_covers_every_track_and_type() -> None:
    item_set = load_item_set(ITEMS)
    assert item_set.meta.synthetic
    assert {i.track for i in item_set.items} == set(Track)
    assert {str(i.question_type) for i in item_set.items} == {
        "mcq_single", "mcq_multi", "numeric", "integer", "matching", "assertion_reason",
        "descriptive",
    }  # fmt: skip
    for item in item_set.items:
        assert item.stem.startswith("[SYNTHETIC")
        assert item.language == "en"
        assert (item.cbse_class in (11, 12)) == (item.track is Track.CBSE)


def test_valid_item_passes() -> None:
    assert Item.model_validate(valid_item()).status == "frozen"


@pytest.mark.parametrize("field", ["cbse_class", "language"])
def test_open_decision_fields_must_be_written_explicitly(field: str) -> None:
    data = valid_item()
    del data[field]
    with pytest.raises(ValidationError, match=field):
        Item.model_validate(data)


def test_language_format_is_checked_but_no_language_is_imposed() -> None:
    assert Item.model_validate(valid_item(language="hi")).language == "hi"
    with pytest.raises(ValidationError):
        Item.model_validate(valid_item(language="English"))


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"cbse_class": 11}, "only allowed on CBSE"),
        ({"track": "cbse", "cbse_class": 13}, "between 1 and 12"),
        ({"answer": {"options": ["A", "B"]}}, "exactly one correct option"),
        ({"answer": {"options": ["Z"]}}, "labels of this item's options"),
        ({"answer": {"options": ["B"], "integer": 3}}, "not allowed"),
        ({"options": [{"label": "A", "text": "1"}]}, "at least two options"),
        ({"options": [{"label": "A", "text": "1"}, {"label": "A", "text": "2"}]}, "unique"),
        ({"question_type": "integer", "answer": {"options": None, "integer": 3}}, "do not take options"),
        ({"question_type": "numeric", "options": [], "answer": {"options": None}}, "need answer.numeric"),
        ({"provenance": {"origin": "past_paper"}}, "must record their source"),
        ({"provenance": {"origin": "synthetic"}}, "SYNTHETIC"),
        ({"stem": "[SYNTHETIC] fake"}, "only synthetic items"),
        ({"rights": {"status": "not_applicable"}}, "need a rights status"),
        ({"reviews": [{"reviewer_id": "author-1", "decision": "accept", "reviewed_on": "2026-12-01"}]}, "author cannot review"),
        ({"reviews": [{"reviewer_id": "rev-1", "decision": "accept", "reviewed_on": "2026-12-01"}]}, "two accepting reviews"),
        ({"rights": {"status": "permission_pending"}}, "settled rights"),
        ({"contamination": {"label": "unchecked"}}, "contamination check"),
    ],
)  # fmt: skip
def test_item_rules(changes: dict[str, Any], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        Item.model_validate(valid_item(**changes))


def test_duplicate_reviewers_rejected() -> None:
    review = {"reviewer_id": "rev-1", "decision": "accept", "reviewed_on": "2026-12-01"}
    with pytest.raises(ValidationError, match="once"):
        Item.model_validate(valid_item(reviews=[review, review]))


def test_synthetic_item_rules() -> None:
    synthetic = valid_item(
        stem="[SYNTHETIC TEST ITEM] 1 + 1?",
        provenance={"origin": "synthetic"},
        rights={"status": "owned"},
    )
    with pytest.raises(ValidationError, match="not_applicable"):
        Item.model_validate(synthetic)


def test_matching_needs_two_pairs() -> None:
    data = valid_item(
        question_type="matching", options=[], answer={"options": None, "matching": {"P": "1"}}
    )
    with pytest.raises(ValidationError, match="two pairs"):
        Item.model_validate(data)


def test_numeric_key_needs_a_tolerance() -> None:
    with pytest.raises(ValidationError, match="abs_tol or rel_tol"):
        NumericKey(value=1.0)
    assert NumericKey(value=1.0, rel_tol=0.01).rel_tol == 0.01


def test_parse_item_set_collects_all_errors() -> None:
    bad_one = valid_item(id="bad-1", answer={"options": ["Z"]})
    bad_two = valid_item(id="bad-2", cbse_class=4)
    good = valid_item(id="good-1")
    with pytest.raises(ItemValidationError) as caught:
        parse_item_set(
            {
                "meta": {"synthetic": False, "description": "x", "schema_version": 2},
                "items": [bad_one, bad_two, good, good],
            }
        )
    text = " | ".join(caught.value.errors)
    assert "bad-1" in text and "bad-2" in text and "good-1: duplicate id" in text


@pytest.mark.parametrize(
    "raw",
    [
        None,
        [],
        {"items": []},
        {"meta": {"synthetic": False, "description": "x", "schema_version": 2}, "items": {}},
    ],
)
def test_parse_item_set_rejects_bad_shapes(raw: Any) -> None:
    with pytest.raises(ItemValidationError):
        parse_item_set(raw)


def test_meta_and_origin_must_agree() -> None:
    with pytest.raises(ItemValidationError, match=r"meta\.synthetic"):
        parse_item_set(
            {
                "meta": {"synthetic": True, "description": "x", "schema_version": 2},
                "items": [valid_item()],
            }
        )


def test_bad_meta_and_bad_item_reported_together() -> None:
    with pytest.raises(ItemValidationError) as caught:
        parse_item_set({"meta": {"synthetic": "maybe"}, "items": ["not a mapping"]})
    assert len(caught.value.errors) >= 2


def test_invalid_yaml(tmp_path: Path) -> None:
    path = tmp_path / "items.yaml"
    path.write_text("items: [unclosed", encoding="utf-8")
    with pytest.raises(ItemValidationError, match="not valid YAML"):
        load_item_set(path)


def test_fixture_generator_reproduces_fixture(tmp_path: Path) -> None:
    import runpy
    import sys
    from io import StringIO

    buffer = StringIO()
    old = sys.stdout
    sys.stdout = buffer
    try:
        runpy.run_path(str(ITEMS.parent / "generate_synthetic_items.py"), run_name="__main__")
    finally:
        sys.stdout = old
    assert buffer.getvalue() == ITEMS.read_text(encoding="utf-8")
    assert yaml.safe_load(buffer.getvalue())["meta"]["synthetic"] is True
