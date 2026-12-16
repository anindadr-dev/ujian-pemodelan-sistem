"""Extract the 100-question bank from the source PDF into structured JSON.

Usage:
    python tools/extract_questions.py "<path-to-pdf>" src/questions.json
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from pypdf import PdfReader

# Private-use glyphs used by the PDF's embedded fonts. The mappings below are
# inferred from context in the document.
PUA_MAP = {
    "\ue081": "(",
    "\ue082": ")",
    "\ue083": "[",
    "\ue084": "]",
    "\ue085": "⟨",
    "\ue086": "⟩",
    "\ue088": "–",
    "\ue089": "–",
    "\ue092": ":",
    "\ue094": ".",
    "\ue09b": "=",
    "\ue09d": "×",
    "\ue09e": "−",
    "\ue09f": "×",
    "\ue0a2": "≈",
    "\ue097": "<",
    "\ue098": ">",
    "\ue099": "≤",
    "\ue09a": "≥",
    "\ue1d7": "→",
    "\ue072": "1",
    "\ue073": "2",
    "\ue074": "3",
    "\ue075": "4",
    "\ue076": "5",
}

RUNNING_HEADER = "TI5003 Pemodelan dan Berpikir Sistem · Bank Soal Pilihan Ganda"
RUNNING_FOOTER_RE = re.compile(r"^Halaman \d+ dari \d+$")
PAGE_RE = re.compile(r"^=== PAGE \d+ ===$")
METADATA_RE = re.compile(
    r"^Kategori (?P<cat>[A-O]) (?P<cat_title>.+?) · Subtopik: (?P<subtopic>.+?) · "
    r"(?P<level>C[1-5]) (?P<level_name>.+?) · (?P<difficulty>Mudah|Sedang|Sulit)$"
)
QUESTION_RE = re.compile(r"^Soal (\d+)$")
EXPLANATION_RE = re.compile(r"^Pembahasan Soal (\d+) · Kunci ([A-E])$")
OPTION_LABEL_RE = re.compile(r"^([A-E])\.\s*(.*)$")

RUMPUN_LABELS = {
    "Materi Kerangka Multi-, Meta-, dan Hybrid Methodology": "Rumpun 1 · Materi Kerangka",
    "Review dan 10 Paper SSM": "Rumpun 2 · Review 10 Paper SSM",
    "Hard System Methodology": "Rumpun 3 · Hard System Methodology",
}

# Category groups from the kisi-kisi in the PDF.
RUMPUN_BY_CATEGORY = {
    **{c: "Materi Kerangka" for c in "ABC"},
    **{c: "Review 10 Paper SSM" for c in "DEFGHIJKLMN"},
    "O": "Hard System Methodology",
}


def clean_text(s: str) -> str:
    s = s.replace("\xa0", " ")
    for src, dst in PUA_MAP.items():
        s = s.replace(src, dst)
    # Remove any unrecognised private-use glyphs (decorative list bullets etc.)
    s = "".join(ch for ch in s if not (0xE000 <= ord(ch) <= 0xF8FF))
    s = s.replace("\u00ad", "")
    s = s.replace("\u02ee", '"')
    return re.sub(r"[ \t]+", " ", s).strip()


def extract_lines(pdf_path: Path) -> list[str]:
    reader = PdfReader(str(pdf_path))
    lines: list[str] = []
    for i, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        lines.append(f"=== PAGE {i + 1} ===")
        lines.extend(text.splitlines())
    cleaned: list[str] = []
    for raw in lines:
        line = clean_text(raw)
        if not line:
            continue
        if PAGE_RE.match(line) or line == RUNNING_HEADER or RUNNING_FOOTER_RE.match(line):
            continue
        cleaned.append(line)
    return cleaned


def join_lines(lines: list[str]) -> str:
    """Join wrapped lines inside one field."""
    text = ""
    for part in lines:
        part = part.strip()
        if not part:
            continue
        if not text:
            text = part
        elif text.endswith(("-", "–", "—")):
            # The PDF wraps long compounds such as "rata-rata" and
            # "issue-based" after the hyphen; joining with a space would
            # create "rata- rata".
            text += part
        else:
            text += " " + part
    text = re.sub(r"\s+", " ", text)
    # A little typographic clean-up for spaces before punctuation.
    text = re.sub(r"\s+([,.;:!?])", r"\1", text)
    text = re.sub(r"\(\s+", "(", text)
    text = re.sub(r"\s+\)", ")", text)
    return text.strip()


def split_sections(lines: list[str]) -> dict[str, list[str]]:
    indexes = {}
    for i, line in enumerate(lines):
        if line == "Bagian I · Soal":
            indexes["questions"] = i
        elif line == "Bagian II · Kunci Jawaban":
            indexes["answers"] = i
        elif line == "Bagian III · Pembahasan":
            indexes["explanations"] = i
        elif line == "Catatan Sumber dan Keterbatasan":
            indexes["notes"] = i
    required = ["questions", "answers", "explanations"]
    if any(key not in indexes for key in required):
        raise ValueError(f"Missing section markers, found: {sorted(indexes)}")
    end_explanations = indexes.get("notes", len(lines))
    return {
        "questions": lines[indexes["questions"] + 1 : indexes["answers"]],
        "answers": lines[indexes["answers"] + 1 : indexes["explanations"]],
        "explanations": lines[indexes["explanations"] + 1 : end_explanations],
    }


def parse_metadata(lines: list[str]) -> tuple[dict, int]:
    """Parse metadata lines starting at lines[0]; return (metadata, next_index)."""
    for consumed in (1, 2, 3):
        candidate = join_lines(lines[:consumed])
        match = METADATA_RE.match(candidate)
        if match:
            data = match.groupdict()
            data["cat_title"] = data["cat_title"].strip()
            data["subtopic"] = data["subtopic"].strip()
            data["level_name"] = data["level_name"].strip()
            return data, consumed
    raise ValueError(f"Could not parse metadata from: {lines[:3]!r}")


def parse_question_bank(lines: list[str]) -> tuple[dict[int, dict], list[str]]:
    blocks: dict[int, list[str]] = {}
    current_no: int | None = None
    for line in lines:
        q = QUESTION_RE.match(line)
        if q:
            current_no = int(q.group(1))
            if current_no in blocks:
                raise ValueError(f"Duplicate question {current_no}")
            blocks[current_no] = []
        elif current_no is not None:
            # Category/rumpun headings (and their wrapped continuation lines)
            # sit between questions and are not part of the previous question.
            if (
                line.startswith("Kategori ")
                and "Subtopik:" not in line
                or line.startswith("RUMPUN ")
            ):
                current_no = None
                continue
            blocks[current_no].append(line)

    questions: dict[int, dict] = {}
    category_titles: dict[str, str] = {}
    for no, block in blocks.items():
        metadata, consumed = parse_metadata(block)
        category_titles[metadata["cat"]] = metadata["cat_title"]
        rest = block[consumed:]
        option_start = next(
            (i for i, line in enumerate(rest) if re.match(r"^A\.\s", line)), None
        )
        if option_start is None:
            raise ValueError(f"Question {no}: no option A found")
        stem_lines = rest[:option_start]
        stem = join_lines(stem_lines)
        option_lines = rest[option_start:]
        options: dict[str, str] = {}
        current_letter: str | None = None
        current_parts: list[str] = []
        for line in option_lines:
            m = OPTION_LABEL_RE.match(line)
            if m:
                if current_letter is not None:
                    options[current_letter] = join_lines(current_parts)
                current_letter = m.group(1)
                current_parts = [m.group(2)]
            else:
                if current_letter is None:
                    raise ValueError(f"Question {no}: stray option line {line!r}")
                current_parts.append(line)
        if current_letter is not None:
            options[current_letter] = join_lines(current_parts)
        if list(options) != list("ABCDE"):
            raise ValueError(f"Question {no}: options parsed as {list(options)}")
        if not stem:
            raise ValueError(f"Question {no}: empty stem")
        questions[no] = {
            "id": no,
            "category": metadata["cat"],
            "categoryTitle": metadata["cat_title"],
            "subtopic": metadata["subtopic"],
            "level": metadata["level"],
            "levelName": metadata["level_name"],
            "difficulty": metadata["difficulty"],
            "stem": stem,
            "options": options,
        }
    return questions, []


def parse_answer_key(lines: list[str]) -> dict[int, str]:
    answers: dict[int, str] = {}
    for line in lines:
        for no, letter in re.findall(r"(\d{1,3})\.\s*([A-E])", line):
            answers[int(no)] = letter
    return answers


def parse_explanations(lines: list[str]) -> dict[int, dict]:
    blocks: dict[int, list[str]] = {}
    current: int | None = None
    for line in lines:
        m = EXPLANATION_RE.match(line)
        if m:
            current = int(m.group(1))
            blocks[current] = []
            continue
        # Category/rumpun headings and their wrapped continuation lines sit
        # between explanations; stop collecting the previous block so heading
        # fragments cannot leak into the last option's explanation.
        if line.startswith("Pembahasan Kategori ") or line.startswith("RUMPUN "):
            current = None
            continue
        if current is None:
            continue
        blocks[current].append(line)

    explanations: dict[int, dict] = {}
    for no, block in blocks.items():
        metadata, consumed = parse_metadata(block)
        rest = block[consumed:]
        # Find fields by their leading labels.
        def find(predicate, start=0):
            for idx in range(start, len(rest)):
                if predicate(rest[idx]):
                    return idx
            return None

        i_jawaban = find(lambda x: x.startswith("Jawaban: "))
        i_alasan = find(lambda x: x.startswith("Alasan:"), i_jawaban or 0)
        i_uraian = find(lambda x: x.startswith("Uraian jawaban:"), i_jawaban or 0)
        i_why = find(lambda x: x.startswith("Mengapa opsi lain kurang tepat"), i_jawaban or 0)
        if i_jawaban is None or i_alasan is None:
            raise ValueError(f"Explanation {no}: missing Jawaban/Alasan")
        jawaban_line = rest[i_jawaban]
        m = re.match(r"^Jawaban:\s*([A-E])\.\s*(.*)$", jawaban_line)
        if not m:
            raise ValueError(f"Explanation {no}: bad Jawaban line: {jawaban_line!r}")
        jawaban_letter, jawaban_text = m.group(1), m.group(2)
        jawaban_end = min(
            idx
            for idx in (i_uraian, i_alasan, i_why)
            if idx is not None and idx > i_jawaban
        )
        jawaban_text = join_lines([jawaban_text, *rest[i_jawaban + 1 : jawaban_end]])
        # Uraian (optional) sits between Jawaban and Alasan.
        uraian = ""
        if i_uraian is not None and i_uraian < (i_alasan or 0):
            inline = re.sub(r"^Uraian jawaban:\s*", "", rest[i_uraian])
            uraian = join_lines([inline, *rest[i_uraian + 1 : i_alasan]])
        alasan_end = i_why if i_why is not None else len(rest)
        inline_alasan = re.sub(r"^Alasan:\s*", "", rest[i_alasan])
        alasan = join_lines([inline_alasan, *rest[i_alasan + 1 : alasan_end]])

        others: dict[str, str] = {}
        if i_why is not None:
            current_letter = None
            current_parts: list[str] = []
            for line in rest[i_why + 1 :]:
                om = OPTION_LABEL_RE.match(line)
                if om and (current_letter is None or om.group(1) != current_letter):
                    if current_letter is not None:
                        others[current_letter] = join_lines(current_parts)
                    current_letter = om.group(1)
                    current_parts = [om.group(2)]
                else:
                    if current_letter is not None:
                        current_parts.append(line)
                    # Lines before the first option label are ignored.
            if current_letter is not None:
                others[current_letter] = join_lines(current_parts)

        explanations[no] = {
            "explanation_key": jawaban_letter,
            "answerText": jawaban_text.strip(),
            "uraian": uraian,
            "alasan": alasan,
            "others": others,
            "meta": metadata,
        }
    return explanations


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: python extract_questions.py <source.pdf> <output.json>")
        return 1
    pdf_path = Path(sys.argv[1])
    out_path = Path(sys.argv[2])
    lines = extract_lines(pdf_path)
    sections = split_sections(lines)
    questions, warnings = parse_question_bank(sections["questions"])
    answers = parse_answer_key(sections["answers"])
    explanations = parse_explanations(sections["explanations"])

    # A section labels for rumpun.
    rumpun_titles = {
        "Materi Kerangka": "Rumpun 1 · Materi Kerangka Multi-, Meta-, dan Hybrid Methodology",
        "Review 10 Paper SSM": "Rumpun 2 · Review dan 10 Paper SSM",
        "Hard System Methodology": "Rumpun 3 · Hard System Methodology",
    }

    problems: list[str] = []
    if sorted(questions) != list(range(1, 101)):
        problems.append(f"Question ids: {sorted(questions)}")
    if sorted(answers) != list(range(1, 101)):
        problems.append(f"Answer ids: {sorted(answers)}")
    if sorted(explanations) != list(range(1, 101)):
        problems.append(f"Explanation ids: {sorted(explanations)}")
    result = []
    for no in range(1, 101):
        q = questions.get(no)
        if not q:
            continue
        key = answers.get(no)
        exp = explanations.get(no)
        if key != exp["explanation_key"]:
            problems.append(f"Q{no}: answer key {key} != explanation key {exp['explanation_key']}")
        if exp["meta"]["cat"] != q["category"]:
            problems.append(f"Q{no}: category mismatch in explanation")
        if exp["meta"]["subtopic"] != q["subtopic"]:
            problems.append(f"Q{no}: subtopic mismatch in explanation")
        if exp["meta"]["difficulty"] != q["difficulty"]:
            problems.append(f"Q{no}: difficulty mismatch in explanation")
        missing_others = [l for l in "ABCDE" if l != key and l not in exp["others"]]
        result.append(
            {
                **q,
                "rumpun": RUMPUN_BY_CATEGORY[q["category"]],
                "rumpunTitle": rumpun_titles[RUMPUN_BY_CATEGORY[q["category"]]],
                "answer": key,
                "explanation": {
                    "answerText": exp["answerText"],
                    "uraian": exp["uraian"],
                    "alasan": exp["alasan"],
                    "others": exp["others"],
                },
                "quality": {"missingOptionExplanations": missing_others},
            }
        )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(result)} questions to {out_path}")
    if warnings:
        print("Warnings:", warnings)
    if problems:
        print("PROBLEMS:")
        for p in problems:
            print(" -", p)
        return 2
    # Diagnostics
    print("All questions have A-E options, answer keys, and explanations.")
    missing = [(r["id"], r["quality"]["missingOptionExplanations"]) for r in result if r["quality"]["missingOptionExplanations"]]
    if missing:
        print("Missing wrong-option explanations:", missing)
    else:
        print("Every wrong option has its own explanation.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
