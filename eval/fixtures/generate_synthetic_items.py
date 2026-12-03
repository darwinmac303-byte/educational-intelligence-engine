"""Generate eval/fixtures/synthetic-items.yaml (synthetic test items only, schema v2).

Usage (from eval/): python fixtures/generate_synthetic_items.py > fixtures/synthetic-items.yaml

The items cite the synthetic maps in fixtures/synthetic-syllabus/ (see
generate_synthetic_maps.py). Nothing here is exam content.
"""

import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eie_eval.bench.textnorm import content_hash
from eie_eval.schema.item import Item

TRACKS = ["cbse", "jee_main", "jee_advanced", "neet"]
SUBJECTS = {
    "cbse": ["mathematics", "physics", "chemistry"],
    "jee_main": ["mathematics", "physics", "chemistry"],
    "jee_advanced": ["mathematics", "physics", "chemistry"],
    "neet": ["physics", "chemistry", "biology"],
}
TYPES = [
    "mcq_single",
    "mcq_single",
    "mcq_single",
    "mcq_multi",
    "mcq_multi",
    "numeric",
    "numeric",
    "integer",
    "integer",
    "matching",
    "assertion_reason",
    "descriptive",
]
DIFF = ["easy", "medium", "hard"]
SKILLS = ["recall", "conceptual", "single_step", "multi_step", "multi_concept"]
P = "[SYNTHETIC TEST ITEM, not exam content]"
AR_OPTIONS = [
    {"label": "A", "text": "Both statements are true and the reason explains the assertion."},
    {
        "label": "B",
        "text": "Both statements are true but the reason does not explain the assertion.",
    },
    {"label": "C", "text": "The assertion is true but the reason is false."},
    {"label": "D", "text": "The assertion is false but the reason is true."},
]


def base(track, n, qt):
    return {
        "id": f"syn-{track}-{n:03d}",
        "track": track,
        "subject": SUBJECTS[track][n % 3],
        "chapter": None,
        "difficulty": DIFF[n % 3],
        "question_type": qt,
    }


def tail(track, n, qt, subject):
    unit = 1 if n <= 6 else 2
    chapter = (n - 1) % 6 + 1
    return {
        "cbse_class": 10 + unit if track == "cbse" else None,
        "language": "en",
        "provenance": {
            "origin": "synthetic",
            "author_id": "synthetic-fixture",
            "created_on": "2026-12-01",
            "source": None,
            "source_url": None,
            "notes": "Generated test fixture for the harness; not exam content.",
            "originality_declaration": True,
            "ai_assistance": "none",
        },
        "rights": {"status": "not_applicable", "holder": None, "evidence": None},
        "reviews": [],
        "split": "dev",
        "contamination": {"label": "unchecked", "checked_on": None, "method": None},
        "status": "draft",
        "version": 1,
        "benchmark_set": "A",
        "family_id": f"fam-{track}-{n:03d}",
        "skill": SKILLS[n % len(SKILLS)],
        "expected_solve_minutes": 2,
        "reference_solution": "Synthetic reference solution for a test item.",
        "syllabus_ref": {
            "map_id": f"syn-{track}",
            "unit": f"syn-{subject}-u{unit}",
            "chapter": f"syn-{subject}-c{chapter}",
            "topics": [f"syn-{subject}-c{chapter}-t1"],
        },
        "pattern_ref": f"syn-pat-{qt}",
        "marking_ref": "syn-mark-all",
    }


items = []
for t_index, track in enumerate(TRACKS):
    for n, qt in enumerate(TYPES, start=1):
        a, b = 3 + n + t_index, 2 + 2 * n + t_index
        item = base(track, n, qt)
        if qt == "mcq_single":
            right = a + b
            values = [right - 2, right, right + 3, right + 5]
            order = values[n % 4 :] + values[: n % 4]
            labels = "ABCD"
            item["stem"] = f"{P} What is {a} + {b}?"
            item["options"] = [{"label": labels[i], "text": str(v)} for i, v in enumerate(order)]
            item["answer"] = {"options": [labels[order.index(right)]]}
        elif qt == "mcq_multi":
            values = [a, a + 1, a + 2, a + 3]
            item["stem"] = f"{P} Which of these numbers are even?"
            item["options"] = [{"label": "ABCD"[i], "text": str(v)} for i, v in enumerate(values)]
            item["answer"] = {"options": ["ABCD"[i] for i, v in enumerate(values) if v % 2 == 0]}
        elif qt == "numeric" and n == 6:
            d, s = 6 * a, 3
            item["stem"] = (
                f"{P} A toy cart travels {d} m in {s} s at constant speed. What is its speed in m/s?"
            )
            item["answer"] = {
                "numeric": {
                    "value": d / s,
                    "unit": "m/s",
                    "abs_tol": None,
                    "rel_tol": 0.01,
                    "exact": f"{d}/{s}",
                    "format": "syn-fmt-decimal",
                }
            }
        elif qt == "numeric":
            item["stem"] = f"{P} What is the length of the diagonal of a square of side {a}?"
            item["answer"] = {
                "numeric": {
                    "value": round(a * 2**0.5, 6),
                    "unit": None,
                    "abs_tol": 0.001,
                    "rel_tol": None,
                    "exact": f"{a}*sqrt(2)",
                    "format": "syn-fmt-decimal",
                }
            }
        elif qt == "integer":
            item["stem"] = f"{P} What is {a} × {b}?"
            item["answer"] = {"integer": a * b, "integer_exact": f"{a}*{b}"}
        elif qt == "matching":
            item["stem"] = f"{P} Match each number in List I with its double in List II."
            item["match_lists"] = {
                "left": [
                    {"label": "P", "text": str(a)},
                    {"label": "Q", "text": str(b)},
                    {"label": "R", "text": str(a + b)},
                ],
                "right": [
                    {"label": "1", "text": str(2 * (a + b))},
                    {"label": "2", "text": str(2 * a)},
                    {"label": "3", "text": str(2 * b)},
                ],
            }
            item["answer"] = {"matching": {"P": "2", "Q": "3", "R": "1"}}
        elif qt == "assertion_reason":
            item["stem"] = (
                f"{P} Assertion: {2 * a} is an even number. "
                "Reason: any whole number multiplied by 2 is even."
            )
            item["options"] = AR_OPTIONS
            item["answer"] = {"options": ["A"]}
        else:
            item["stem"] = f"{P} In one sentence, explain why {2 * a} is an even number."
            item["answer"] = {
                "reference_text": f"{2 * a} is 2 × {a}, so it is divisible by 2.",
                "marking_points": [
                    {"point": "States that the number is 2 times a whole number", "marks": 1}
                ],
            }
        item.update(tail(track, n, qt, item["subject"]))
        # Hash the question, then mark the item submitted (every author-side field is filled).
        item["contamination"]["content_hash"] = content_hash(Item.model_validate(item))
        item["status"] = "submitted"
        items.append(item)

doc = {
    "meta": {
        "synthetic": True,
        "description": (
            "SYNTHETIC test items for the harness and the bench tools. Not exam content, "
            "not a syllabus mapping and not part of EIE-Bench. Subjects, chapters and "
            "question types are placeholders chosen to exercise every scorer and check; "
            "they say nothing about any exam's pattern. Language and CBSE classes follow "
            "the EIE-Bench v1 policy (owner decisions B1 and B2); the product-wide "
            "questions Q2 and Q3 stay open."
        ),
        "schema_version": 2,
    },
    "items": items,
}
header = "# Generated synthetic fixture. Not exam content. See eval/README.md.\n"
sys.stdout.write(header + yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=100))
