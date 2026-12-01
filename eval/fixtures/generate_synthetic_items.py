"""Generate eval/fixtures/synthetic-items.yaml (synthetic test items only).

Usage (from eval/): python fixtures/generate_synthetic_items.py > fixtures/synthetic-items.yaml
"""

import sys

import yaml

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


def tail():
    return {
        "cbse_class": None,
        "language": None,
        "provenance": {
            "origin": "synthetic",
            "author_id": "synthetic-fixture",
            "created_on": "2026-12-01",
            "source": None,
            "source_url": None,
            "notes": "Generated test fixture for the harness; not exam content.",
        },
        "rights": {"status": "not_applicable", "holder": None, "evidence": None},
        "reviews": [],
        "split": "dev",
        "contamination": {"label": "unchecked", "checked_on": None, "method": None},
        "status": "draft",
        "version": 1,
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
                    "exact": None,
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
                }
            }
        elif qt == "integer":
            item["stem"] = f"{P} What is {a} × {b}?"
            item["answer"] = {"integer": a * b}
        elif qt == "matching":
            item["stem"] = (
                f"{P} Match each number on the left with its double on the right. "
                f"Left: P) {a}, Q) {b}, R) {a + b}. Right: 1) {2 * (a + b)}, 2) {2 * a}, 3) {2 * b}."
            )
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
            item["answer"] = {"reference_text": f"{2 * a} is 2 × {a}, so it is divisible by 2."}
        item.update(tail())
        items.append(item)

doc = {
    "meta": {
        "synthetic": True,
        "description": (
            "SYNTHETIC test items for the 0.5-A harness. Not exam content, not a syllabus "
            "mapping and not part of EIE-Bench. Subjects and question types are placeholders "
            "chosen to exercise every scorer; they say nothing about any exam's pattern. "
            "cbse_class and language are null because Q2 and Q3 are OPEN."
        ),
    },
    "items": items,
}
header = "# Generated synthetic fixture. Not exam content. See eval/README.md.\n"
sys.stdout.write(header + yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=100))
