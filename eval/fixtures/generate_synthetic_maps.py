"""Generate eval/fixtures/synthetic-syllabus/*.yaml (synthetic test maps only).

These maps exist to test the bench tools. Every name in them is a placeholder;
they say nothing about any exam's syllabus, pattern or marking scheme. Real
maps live in eval/syllabus/ and come only from official documents.

Usage (from eval/): python fixtures/generate_synthetic_maps.py
"""

from pathlib import Path

import yaml

OUT = Path(__file__).resolve().parent / "synthetic-syllabus"
TRACKS = ["cbse", "jee_main", "jee_advanced", "neet"]
SUBJECTS = {
    "cbse": ["mathematics", "physics", "chemistry"],
    "jee_main": ["mathematics", "physics", "chemistry"],
    "jee_advanced": ["mathematics", "physics", "chemistry"],
    "neet": ["physics", "chemistry", "biology"],
}
# Placeholder proportions, invented for tests. Not any exam's pattern.
COUNTS = {
    "mcq_single": 6,
    "mcq_multi": 2,
    "numeric": 2,
    "integer": 2,
    "matching": 1,
    "assertion_reason": 1,
    "descriptive": 1,
}
SOURCE = {"source": "syn-src", "page": 1}


def chapter(subject: str, number: int) -> dict[str, object]:
    return {
        "id": f"syn-{subject}-c{number}",
        "name": f"Synthetic chapter {subject[0].upper()}{number}",
        "source": SOURCE,
        "topics": [
            {"id": f"syn-{subject}-c{number}-t{t}", "text": f"Synthetic topic {t}"} for t in (1, 2)
        ],
    }


def unit(track: str, subject: str, number: int) -> dict[str, object]:
    data: dict[str, object] = {
        "id": f"syn-{subject}-u{number}",
        "name": f"Synthetic unit {subject[0].upper()}{number}",
        "source": SOURCE,
        "chapters": [chapter(subject, 3 * (number - 1) + k) for k in (1, 2, 3)],
    }
    if track == "cbse":
        data["class_level"] = 10 + number  # units 1 and 2 stand for Classes 11 and 12
    return data


def build(track: str) -> dict[str, object]:
    return {
        "map_id": f"syn-{track}",
        "track": track,
        "exam_cycle": "synthetic",
        "synthetic": True,
        "description": (
            "SYNTHETIC map for testing the bench tools. Not this exam's syllabus, "
            "pattern or marking scheme; every name is a placeholder."
        ),
        "status": "draft",
        "sources": [
            {
                "id": "syn-src",
                "title": "Synthetic source for tests",
                "publisher": "none (synthetic)",
                "exam_cycle": "synthetic",
                "received_via": "synthetic",
            }
        ],
        "subjects": [
            {
                "id": subject,
                "name": f"Synthetic subject {subject}",
                "units": [unit(track, subject, 1), unit(track, subject, 2)],
            }
            for subject in SUBJECTS[track]
        ],
        "patterns": [
            {
                "id": f"syn-pat-{qt}",
                "question_type": qt,
                "description": "Synthetic pattern entry for tests",
                "source": SOURCE,
                "count_in_paper": count,
            }
            for qt, count in COUNTS.items()
        ],
        "marking": [
            {
                "id": "syn-mark-all",
                "applies_to": list(COUNTS),
                "description": "Synthetic marking entry for tests",
                "source": SOURCE,
                "correct": 4,
                "incorrect": -1,
                "unanswered": 0,
            }
        ],
        "answer_formats": [
            {
                "id": "syn-fmt-decimal",
                "applies_to": ["numeric"],
                "description": "Synthetic answer format for tests",
                "source": SOURCE,
            },
            {
                "id": "syn-fmt-integer",
                "applies_to": ["integer"],
                "description": "Synthetic answer format for tests",
                "source": SOURCE,
            },
        ],
    }


def render(track: str) -> str:
    header = "# Generated synthetic map for tests. Not exam content. See eval/README.md.\n"
    return header + yaml.safe_dump(build(track), sort_keys=False, width=100)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for name in TRACKS:
        (OUT / f"{name}.yaml").write_text(render(name), encoding="utf-8")
