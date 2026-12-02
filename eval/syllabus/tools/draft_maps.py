"""Draft the EIE-Bench syllabus maps from the official documents' text.

This is a drafting aid, kept so the maps can be regenerated and diffed. It
reads text that ``pdftotext -layout`` (poppler-utils) extracted from the
official PDFs, which are not stored in this repository, and writes
``eval/syllabus/<track>.yaml``. Every map it writes is a *draft*: the owner
checks it against the PDFs and confirms it (``status: confirmed``).

Usage (from eval/), with each document's text saved as ``<sha256>.txt``:

    pdftotext -layout <official.pdf> <text-dir>/<sha256 of the pdf>.txt
    python syllabus/tools/draft_maps.py <text-dir>

The script checks each text file name against the SHA-256 recorded below, so
a map always says exactly which file it came from. Exam patterns and marking
schemes are not parsed: they are short, and are entered below as quoted from
the documents, with page and section.
"""

from __future__ import annotations

import re
import sys
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

OUT = Path(__file__).resolve().parents[1]
RECEIVED = "2026-12-01"
RECEIVED_NOTE = (
    "Uploaded by the owner on 2026-12-01. The file name matches the link to this document "
    "on the publisher's official site (the url). The SHA-256 is of the uploaded file."
)

SOURCES: dict[str, dict[str, Any]] = {
    "jm27-syllabus": {
        "title": "Syllabus for JEE (Main) - 2027",
        "publisher": "National Testing Agency (NTA)",
        "exam_cycle": "JEE (Main) 2027",
        "url": "https://cdnbbsr.s3waas.gov.in/s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads/2026/10/20261024683680768.pdf",
        "sha256": "823ec5afaf30f19d4f0dc375159d8b843b944633e4edda58c9d910c145c32ccd",
        "size_bytes": 1233123,
        "pages": 17,
    },
    "jm27-bulletin": {
        "title": "Information Bulletin, Joint Entrance Examination (Main) - 2027",
        "publisher": "National Testing Agency (NTA)",
        "exam_cycle": "JEE (Main) 2027",
        "url": "https://cdnbbsr.s3waas.gov.in/s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads/2026/10/202610241890224107.pdf",
        "sha256": "c2532df2a228836eeea057a60899f7eb44b9ef091d9927cdac5272126cfb9958",
        "size_bytes": 6576588,
        "pages": 93,
    },
    "neet26-syllabus": {
        "title": (
            "Syllabus for NEET (UG) - 2026 "
            "(NMC UGMEB public notice of 22-12-2025, with the syllabus)"
        ),
        "publisher": "National Medical Commission (NMC), Under Graduate Medical Education Board",
        "exam_cycle": "NEET (UG) 2026",
        "url": "https://cdnbbsr.s3waas.gov.in/s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/01/202601081066816297.pdf",
        "sha256": "8b16375b6143a29743d3392915bbed0f886d3764f2f2d17932faa0b852a3a089",
        "size_bytes": 873171,
        "pages": 18,
    },
    "neet26-bulletin": {
        "title": "Information Bulletin NEET (UG) - 2026",
        "publisher": "National Testing Agency (NTA)",
        "exam_cycle": "NEET (UG) 2026",
        "url": "https://cdnbbsr.s3waas.gov.in/s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/02/202602231394640855.pdf",
        "sha256": "7fe3e759901c3167d4b1776216d910b966618a718b569c9a6f9df70cb9cebad1",
        "size_bytes": 208494,
        "pages": None,
        "notes": (
            "Received as a text file (202602231394640855.pdf.txt), not the original PDF. "
            "The SHA-256 is that of the text file. Replace it with the PDF's hash when "
            "the PDF is uploaded."
        ),
    },
    "cbse27-physics": {
        "title": "CBSE Senior Secondary Curriculum 2026-27: Physics (042), Classes XI-XII",
        "publisher": "Central Board of Secondary Education (CBSE)",
        "exam_cycle": "CBSE 2026-27",
        "url": "https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Physics_SecP2_2026-27.pdf",
        "sha256": "9e32271cf5a86caa605cffe2a4b5e19710abc3d3a8715ef725ba78cd94caf1f7",
        "size_bytes": 345709,
        "pages": 23,
    },
    "cbse27-maths": {
        "title": "CBSE Senior Secondary Curriculum 2026-27: Mathematics (041), Classes XI-XII",
        "publisher": "Central Board of Secondary Education (CBSE)",
        "exam_cycle": "CBSE 2026-27",
        "url": "https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Maths_SecP2_2026-27.pdf",
        "sha256": "5bf4105d4076189fe00b879fd6d41ffadec87a894a078a7fb912b2f219769572",
        "size_bytes": 452732,
        "pages": 12,
    },
    "cbse27-chemistry": {
        "title": "CBSE Senior Secondary Curriculum 2026-27: Chemistry (043), Classes XI-XII",
        "publisher": "Central Board of Secondary Education (CBSE)",
        "exam_cycle": "CBSE 2026-27",
        "url": "https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Chemistry_SecP2_2026-27.pdf",
        "sha256": "5610f09d357d3ccc9a7b39fc29cb7b1f4530847753783b16c72fff691acd2418",
        "size_bytes": 639598,
        "pages": 15,
    },
    "cbse27-biology": {
        "title": "CBSE Senior Secondary Curriculum 2026-27: Biology (044), Classes XI-XII",
        "publisher": "Central Board of Secondary Education (CBSE)",
        "exam_cycle": "CBSE 2026-27",
        "url": "https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Biology_SecP2_2026-27.pdf",
        "sha256": "3a5767515b41b12b9356151e759beba48bb15a1b711b96c321fa273a7fa7a6ee",
        "size_bytes": 414058,
        "pages": 15,
    },
}

ROMAN = {"I": 1, "V": 5, "X": 10, "L": 50}
EXTRACTION_NOTE = (
    "Unit, chapter and topic text was extracted from the PDF with pdftotext and joined "
    "line by line (eval/syllabus/tools/draft_maps.py). Formulas and tables can lose their "
    "layout in extraction; the official PDF page is the authority."
)


def roman(text: str) -> int:
    if text.isdigit():
        return int(text)
    total = 0
    for i, ch in enumerate(text):
        value = ROMAN[ch]
        total += -value if i + 1 < len(text) and ROMAN[text[i + 1]] > value else value
    return total


@dataclass
class Line:
    page: int  # 1-based PDF page
    text: str


@dataclass
class Block:
    """A unit or chapter heading and the official text under it."""

    number: int
    name: str
    page: int
    lines: list[str] = field(default_factory=list)
    children: list[Block] = field(default_factory=list)
    group: str | None = None


def read_lines(text: str) -> list[Line]:
    out = []
    for index, page in enumerate(text.split("\f"), start=1):
        out += [Line(index, raw.rstrip()) for raw in page.split("\n")]
    return out


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


BULLET = re.compile(r"^[•\uf0b7\uf0d8]\s*")
NUMBERED = re.compile(r"^\(?\d{1,2}[.)]\s")


def topics(lines: list[str]) -> list[str]:
    """Split official text into topics: one per paragraph, bullet or numbered entry.

    A paragraph ends at a blank line, or where a line ending in a full stop is
    followed by a line starting with a capital letter."""
    paragraphs: list[list[str]] = []
    previous = ""
    for raw in lines:
        line = raw.strip()
        if not line:
            previous = ""
            if paragraphs and paragraphs[-1]:
                paragraphs.append([])
            continue
        starts = (
            not paragraphs
            or not paragraphs[-1]
            or BULLET.match(line)
            or NUMBERED.match(line)
            or (previous.endswith((".", ":")) and line[0].isupper())
        )
        if not paragraphs or (starts and paragraphs[-1]):
            paragraphs.append([])
        paragraphs[-1].append(BULLET.sub("", line))
        previous = line
    return [clean(" ".join(p)) for p in paragraphs if p and clean(" ".join(p))]


def source_loc(source: str, page: int, section: str | None = None) -> dict[str, Any]:
    loc: dict[str, Any] = {"source": source, "page": page}
    if section:
        loc["section"] = section
    return loc


def chapter_entry(cid: str, block: Block, source: str, section: str) -> dict[str, Any]:
    found = topics(block.lines)
    return {
        "id": cid,
        "name": block.name,
        "source": source_loc(source, block.page, section),
        "topics": [{"id": f"t{k:02d}", "text": t} for k, t in enumerate(found, start=1)],
    }


# --- JEE Main and NEET: units only ------------------------------------------

UNIT = re.compile(r"^\s*(?:MATHEMATICS\s+)?UNITS?\s*([0-9]+|[IVXL]+)\s*:\s*(.+?)\s*:?\s*$")
GROUPS = ("PHYSICAL CHEMISTRY", "INORGANIC CHEMISTRY", "ORGANIC CHEMISTRY")


def parse_units(
    lines: list[Line], subjects: dict[str, str], noise: re.Pattern[str]
) -> dict[str, list[Block]]:
    """Units per subject. ``subjects`` maps a heading line (e.g. "PHYSICS") to an id."""
    found: dict[str, list[Block]] = {s: [] for s in subjects.values()}
    subject: str | None = None
    group: str | None = None
    current: Block | None = None
    for line in lines:
        text = line.text.strip()
        if noise.search(line.text):
            continue
        if text.startswith("MATHEMATICS UNIT"):
            subject = subjects["MATHEMATICS"]
        if text in subjects:
            subject, group, current = subjects[text], None, None
            continue
        if text in GROUPS:
            group = text.title()
            continue
        match = UNIT.match(line.text)
        if match and subject is not None:
            current = Block(roman(match.group(1)), clean(match.group(2)), line.page, group=group)
            found[subject].append(current)
            continue
        if current is not None:
            current.lines.append(line.text)
    return found


def unit_map_subjects(
    units: dict[str, list[Block]], names: dict[str, str], prefix: str, source: str
) -> list[dict[str, Any]]:
    subjects = []
    for sid, blocks in units.items():
        code = sid[:3]
        entries = []
        for block in blocks:
            uid = f"{prefix}-{code}-u{block.number:02d}"
            section = f"Unit {block.number}" + (f" ({block.group})" if block.group else "")
            entries.append(
                {
                    "id": uid,
                    "name": block.name,
                    "source": source_loc(source, block.page, section),
                    "chapters": [chapter_entry(f"{uid}-c1", block, source, section)],
                }
            )
        subjects.append({"id": sid, "name": names[sid], "units": entries})
    return subjects


def jee_main(text: str) -> dict[str, Any]:
    lines = read_lines(text)
    end = next(i for i, ln in enumerate(lines) if "Paper 2A" in ln.text)
    noise = re.compile(
        r"^\s*(Syllabus for JEE \(Main\) - 2027|Syllabus for JEE Main Paper 1.*|\d{1,3})\s*$"
    )
    units = parse_units(
        lines[:end],
        {"MATHEMATICS": "mathematics", "PHYSICS": "physics", "CHEMISTRY": "chemistry"},
        noise,
    )
    _expect(units, {"mathematics": 14, "physics": 20, "chemistry": 20})
    bulletin = "jm27-bulletin"
    pattern = "2.4 Pattern of Examination, Paper 1 (B.E./B.Tech.)"
    return {
        "map_id": "jee_main-2027",
        "track": "jee_main",
        "exam_cycle": "JEE (Main) 2027",
        "synthetic": False,
        "description": (
            "JEE (Main) 2027 Paper 1 (B.E./B.Tech.): Mathematics, Physics and Chemistry. "
            "Units from the official syllabus; pattern and marking from the 2027 "
            "Information Bulletin."
        ),
        "status": "draft",
        "sources": [_source("jm27-syllabus"), _source("jm27-bulletin")],
        "subjects": unit_map_subjects(
            units,
            {"mathematics": "Mathematics", "physics": "Physics", "chemistry": "Chemistry"},
            "jm",
            "jm27-syllabus",
        ),
        "patterns": [
            {
                "id": "jm-p1-section-a",
                "question_type": "mcq_single",
                "description": (
                    "Section A: Multiple-Choice Questions (MCQs), 20 per subject. Marked as "
                    "'Correct Answer or the Most Appropriate Answer'."
                ),
                "source": source_loc(bulletin, 17, pattern),
                "count_in_paper": 20,
            },
            {
                "id": "jm-p1-section-b",
                "question_type": "integer",
                "description": (
                    "Section B: 5 questions per subject whose answers are filled in as a "
                    "numerical value; the candidate enters the correct integer value, "
                    "rounded off to the nearest integer."
                ),
                "source": source_loc(bulletin, 17, pattern),
                "count_in_paper": 5,
            },
        ],
        "marking": [
            {
                "id": "jm-mcq",
                "applies_to": ["mcq_single"],
                "description": (
                    "Correct answer or the most appropriate answer: four marks (+4). "
                    "Incorrect answer: minus one mark (-1). Unanswered or marked for review "
                    "without selecting any option: no mark (0)."
                ),
                "source": source_loc(bulletin, 17, f"{pattern}, item 2"),
                "correct": 4,
                "incorrect": -1,
                "unanswered": 0,
            },
            {
                "id": "jm-numerical",
                "applies_to": ["integer"],
                "description": (
                    "Questions for which the answer is a numerical value. Correct answer: "
                    "four marks (+4). Incorrect answer: minus one mark (-1). Unanswered or "
                    "marked for review without filling any numerical value: no mark (0)."
                ),
                "source": source_loc(bulletin, 17, f"{pattern}, item 3"),
                "correct": 4,
                "incorrect": -1,
                "unanswered": 0,
            },
        ],
        "answer_formats": [
            {
                "id": "jm-section-b-integer",
                "applies_to": ["integer"],
                "description": (
                    "Enter the correct integer value of the answer on the on-screen virtual "
                    "numeric keypad; the answer is rounded off to the nearest integer."
                ),
                "source": source_loc(bulletin, 17, f"{pattern}, item 1"),
            }
        ],
        "notes": [
            "The official syllabus lists units with no chapter level, so each unit is mapped "
            "to one chapter of the same name (chapter id = unit id + '-c1').",
            "Chemistry units 1-8 are under 'Physical Chemistry', 9-12 under 'Inorganic "
            "Chemistry' and 13-20 under 'Organic Chemistry' (shown in each unit's section).",
            "Unit names are copied as printed, including the document's own spellings "
            "(e.g. 'INTEGRAL CALCULAS', 'DIFFRENTIAL EQUATIONS').",
            "Section B is mapped to question_type integer because the candidate enters an "
            "integer rounded to the nearest integer. To be confirmed by the owner.",
            "Section A is mapped to mcq_single ('the Most Appropriate Answer'). To be "
            "confirmed by the owner.",
            EXTRACTION_NOTE,
        ],
    }


def neet(text: str) -> dict[str, Any]:
    lines = read_lines(text)
    start = next(i for i, ln in enumerate(lines) if "SYLLABUS FOR NEET (UG) - 2026" in ln.text)
    kept: list[Line] = []
    skipping = False
    for line in lines[start + 1 :]:
        if re.match(r"^\s*File No\. U-14023", line.text):
            skipping = True
        if not skipping:
            kept.append(line)
        if "Syllabus for NEET UG-2026.pdf)" in line.text:
            skipping = False
    noise = re.compile(r"^\s*\d{1,3}\s*$")
    units = parse_units(
        kept, {"PHYSICS": "physics", "CHEMISTRY": "chemistry", "BIOLOGY": "biology"}, noise
    )
    _expect(units, {"physics": 20, "chemistry": 20, "biology": 10})
    bulletin = "neet26-bulletin"
    pattern = "Chapter 4, 2. Pattern of the Test"
    return {
        "map_id": "neet-2026",
        "track": "neet",
        "exam_cycle": "NEET (UG) 2026",
        "synthetic": False,
        "description": (
            "NEET (UG) 2026: Physics, Chemistry and Biology (Botany and Zoology). Units "
            "from the NMC syllabus; pattern and marking from the NTA Information Bulletin."
        ),
        "status": "draft",
        "sources": [_source("neet26-syllabus"), _source("neet26-bulletin")],
        "subjects": unit_map_subjects(
            units,
            {"physics": "Physics", "chemistry": "Chemistry", "biology": "Biology"},
            "neet",
            "neet26-syllabus",
        ),
        "patterns": [
            {
                "id": "neet-mcq",
                "question_type": "mcq_single",
                "description": (
                    "MCQ (Multiple Choice Questions) with four options and single correct "
                    "answer/best option. 180 compulsory questions: Physics 45, Chemistry 45, "
                    "Biology (Botany and Zoology) 90."
                ),
                "source": {"source": bulletin, "section": pattern},
                "count_in_paper": 180,
            }
        ],
        "marking": [
            {
                "id": "neet-mcq",
                "applies_to": ["mcq_single"],
                "description": (
                    "Correct answer or the most appropriate answer: four marks (+4). Any "
                    "incorrect option marked: minus one mark (-1). Unanswered: no mark (0). "
                    "Where a question is found to have more than one correct option, all "
                    "options correct, or no correct option, the bulletin's rules (i) to (iii) "
                    "apply."
                ),
                "source": {"source": bulletin, "section": "Chapter 4, 3. Important Points to Note"},
                "correct": 4,
                "incorrect": -1,
                "unanswered": 0,
            }
        ],
        "notes": [
            "The NMC syllabus lists units with no chapter level, so each unit is mapped to one "
            "chapter of the same name (chapter id = unit id + '-c1').",
            "The bulletin groups Botany and Zoology under Biology (90 questions) and gives no "
            "separate counts; the syllabus has one Biology list. Biology is one subject here.",
            "The bulletin was received as a text file, so its location is given by section; "
            "the syllabus pages are PDF page numbers.",
            "Chemistry units 1-8 are under 'Physical Chemistry', 9-12 under 'Inorganic "
            "Chemistry' and 13-20 under 'Organic Chemistry' (shown in each unit's section).",
            EXTRACTION_NOTE,
        ],
    }


# --- CBSE: units with chapters, Classes XI and XII --------------------------

CBSE_UNIT = re.compile(r"^\s*Unit\s*[-–—]?\s*([IVX]+|\d+)\s*[:.]?\s+(\S.*?)\s*$")
CBSE_CHAPTER = re.compile(r"^\s*Chapter\s*[-–—]\s*(\d+)\s*:\s*(.+?)\s*$")
MATHS_CHAPTER = re.compile(r"^\s*(\d+)\.\s{2,}(\S.*?)\s*$")


@dataclass(frozen=True)
class Range:
    start: str  # regex for the first line of the detailed theory content
    end: str  # regex for the first line after it
    after: str | None = None  # start searching after this regex


def cbse_blocks(
    lines: list[Line], rng: Range, chapter: re.Pattern[str] | None, excluded: list[str]
) -> list[Block]:
    """Units and chapters in the detailed theory content. Without a chapter pattern
    (a curriculum that lists units only), each unit becomes one chapter."""
    index = 0
    if rng.after:
        index = next(i for i, ln in enumerate(lines) if re.search(rng.after, ln.text))
    start = next(i for i in range(index, len(lines)) if re.search(rng.start, lines[i].text))
    end = next(i for i in range(start + 1, len(lines)) if re.search(rng.end, lines[i].text))
    units: list[Block] = []
    current: Block | None = None
    note: list[str] | None = None
    for line in lines[start:end]:
        if re.fullmatch(r"\s*\d{1,3}\s*", line.text):
            continue  # page numbers
        if note is not None or line.text.strip().startswith("(Topics excluded:"):
            note = [*(note or []), line.text.strip()]
            if line.text.strip().endswith(")"):
                where = f"{units[-1].children[-1].name}" if units and units[-1].children else ""
                excluded.append(f"{where}: {clean(' '.join(note))}")
                note = None
            continue
        unit = CBSE_UNIT.match(line.text)
        if unit:
            units.append(Block(roman(unit.group(1)), clean(unit.group(2)), line.page))
            current = None
            if chapter is None:
                current = Block(units[-1].number, units[-1].name, line.page)
                units[-1].children.append(current)
            continue
        found = chapter.match(line.text) if chapter else None
        if found and units:
            current = Block(int(found.group(1)), clean(found.group(2)), line.page)
            units[-1].children.append(current)
            continue
        if current is not None:
            current.lines.append(line.text)
    return units


CBSE_DOCS = {
    "physics": (
        "cbse27-physics",
        "phy",
        CBSE_CHAPTER,
        Range(r"^Unit I:", r"^\s*PRACTICALS\s*$"),
        Range(r"^Unit I:\s+Electrostatics", r"^\s*PRACTICALS\s*$", after=r"CLASS XII \(2026-27\)"),
    ),
    "mathematics": (
        "cbse27-maths",
        "mat",
        MATHS_CHAPTER,
        Range(r"^Unit-I: Sets and Functions", r"MATHEMATICS QUESTION PAPER DESIGN"),
        Range(r"^Unit-I: Relations and Functions", r"MATHEMATICS \(Code No"),
    ),
    "chemistry": (
        "cbse27-chemistry",
        "che",
        None,
        Range(r"^Unit 1: Some Basic Concepts of Chemistry", r"Note: The following topics"),
        Range(r"^Unit 1: Solutions", r"Note: The following topics", after=r"^\s*CLASS XII\s*$"),
    ),
    "biology": (
        "cbse27-biology",
        "bio",
        CBSE_CHAPTER,
        Range(r"Unit-I Diversity of Living Organisms", r"assessed only formatively|^\s*PRACTICALS"),
        Range(
            r"Unit-VI Reproduction",
            r"assessed only formatively|^\s*PRACTICALS",
            after=r"CLASS XII \(2026 - 27\)",
        ),
    ),
}
EXPECTED_CBSE = {
    ("physics", 11): (10, 14),
    ("physics", 12): (9, 14),
    ("chemistry", 11): (9, 9),
    ("chemistry", 12): (10, 10),
    ("mathematics", 11): (5, 13),
    ("mathematics", 12): (6, 13),
    ("biology", 11): (5, 19),
    ("biology", 12): (5, 13),
}


def _cbse_chapter_id(
    sid: str, code: str, level: int, uid: str, number: int, chapter_re: re.Pattern[str] | None
) -> str:
    """Physics and Biology number chapters through each class; Mathematics restarts the
    numbering in every unit; Chemistry has units only."""
    if chapter_re is None:
        return f"{uid}-c1"
    if sid == "mathematics":
        return f"{uid}-c{number:02d}"
    return f"cbse-{code}-{level}-c{number:02d}"


def cbse(texts: dict[str, str]) -> dict[str, Any]:
    subjects = []
    excluded: list[str] = []
    for sid, (source, code, chapter_re, eleven, twelve) in CBSE_DOCS.items():
        lines = read_lines(texts[source])
        units_out = []
        for level, rng in ((11, eleven), (12, twelve)):
            blocks = cbse_blocks(lines, rng, chapter_re, excluded)
            counts = (len(blocks), sum(len(b.children) for b in blocks))
            if counts != EXPECTED_CBSE[(sid, level)]:
                raise SystemExit(f"{sid} class {level}: found {counts} units/chapters")
            for block in blocks:
                uid = f"cbse-{code}-{level}-u{block.number:02d}"
                section = f"Class {'XI' if level == 11 else 'XII'}, Unit {block.number}"
                units_out.append(
                    {
                        "id": uid,
                        "name": block.name,
                        "source": source_loc(source, block.page, section),
                        "class_level": level,
                        "chapters": [
                            chapter_entry(
                                _cbse_chapter_id(sid, code, level, uid, ch.number, chapter_re),
                                ch,
                                source,
                                f"{section}, Chapter {ch.number}",
                            )
                            for ch in block.children
                        ],
                    }
                )
        subjects.append({"id": sid, "name": sid.title(), "units": units_out})
    return {
        "map_id": "cbse-2026-27",
        "track": "cbse",
        "exam_cycle": "CBSE 2026-27",
        "synthetic": False,
        "description": (
            "CBSE Senior Secondary Classes XI and XII, 2026-27 (owner decision B2): Physics, "
            "Chemistry, Mathematics and Biology theory units and chapters."
        ),
        "status": "draft",
        "sources": [
            _source(s)
            for s in ("cbse27-physics", "cbse27-chemistry", "cbse27-maths", "cbse27-biology")
        ],
        "subjects": subjects,
        "patterns": [],
        "marking": [],
        "notes": [
            "No question types, counts or marking yet: each curriculum gives only competency "
            "weights and refers to the 2026-27 Sample Question Paper for the question-paper "
            "design. Patterns and marking are added from the Sample Question Papers and their "
            "marking schemes.",
            "Theory content only; practicals are not mapped.",
            "Topics listed in a curriculum as 'assessed only formatively' (Chemistry "
            "Classes XI and XII; Mathematics Class XI; Biology Classes XI and XII) are left "
            "out, because they are not assessed in the board examination.",
            "The Chemistry curriculum lists units with no chapter level, so each Chemistry "
            "unit is mapped to one chapter of the same name (chapter id = unit id + '-c1'). "
            "Its unit names are taken from the detailed syllabus; the course-structure table "
            "words some differently (e.g. 'Chemical Thermodynamics' for Unit 5).",
            *(f"Excluded by the curriculum, {text}" for text in excluded),
            "Each curriculum says content marked as excluded in the NCERT textbooks for "
            "2026-27 is not assessed. Those exclusions are in the textbooks, not in these "
            "documents, and are not reflected here.",
            "Unit marks are in each curriculum's course structure; no chapter weights are "
            "recorded, so the chapter draw is equal-weighted unless the owner decides otherwise.",
            "Chapter numbers restart in Class XII, so ids carry the class (e.g. cbse-phy-12-c01). "
            "Mathematics numbers its chapters within each unit, so its chapter ids carry the "
            "unit (e.g. cbse-mat-11-u02-c01).",
            EXTRACTION_NOTE,
        ],
    }


# --- shared ------------------------------------------------------------------


def _source(key: str) -> dict[str, Any]:
    data = dict(SOURCES[key])
    out: dict[str, Any] = {
        "id": key,
        "title": data["title"],
        "publisher": data["publisher"],
        "exam_cycle": data["exam_cycle"],
        "received_via": "owner_upload",
        "url": data["url"],
        "retrieved_on": RECEIVED,
        "sha256": data["sha256"],
        "size_bytes": data["size_bytes"],
    }
    if data.get("pages"):
        out["pages"] = data["pages"]
    out["notes"] = " ".join(filter(None, [RECEIVED_NOTE, data.get("notes")]))
    return out


def _expect(units: dict[str, list[Block]], counts: dict[str, int]) -> None:
    for subject, n in counts.items():
        numbers = [b.number for b in units[subject]]
        if numbers != list(range(1, n + 1)):
            raise SystemExit(f"{subject}: expected units 1..{n}, found {numbers}")


def load_texts(directory: Path) -> Iterator[tuple[str, str]]:
    for key, data in SOURCES.items():
        path = directory / f"{data['sha256']}.txt"
        if not path.is_file():
            raise SystemExit(f"missing {path.name} (text of {key})")
        yield key, path.read_text(encoding="utf-8")


def write(name: str, data: dict[str, Any]) -> None:
    header = (
        "# DRAFT syllabus and pattern map, generated by syllabus/tools/draft_maps.py from\n"
        "# the official documents listed under `sources`. It becomes usable for real items\n"
        "# only when the owner checks it against those documents and confirms it.\n"
    )
    text = yaml.safe_dump(data, sort_keys=False, allow_unicode=True, width=100)
    (OUT / f"{name}.yaml").write_text(header + text, encoding="utf-8")


def main(directory: Path) -> None:
    texts = dict(load_texts(directory))
    write("jee_main", jee_main(texts["jm27-syllabus"]))
    write("neet", neet(texts["neet26-syllabus"]))
    write("cbse", cbse(texts))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
