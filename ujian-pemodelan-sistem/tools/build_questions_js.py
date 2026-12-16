"""Build assets/questions.js from data/questions.json.

Usage:
    python tools/build_questions_js.py data/questions.json assets/questions.js
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path


def normalize_text(value: str) -> str:
    if not isinstance(value, str):
        return value
    # Tidy the spacing of the ket notation that comes from the PDF equations.
    value = re.sub(r"⟨\s*k\s*⟩", "⟨k⟩", value)
    value = re.sub(r"\s+([,.;:!?])", r"\1", value)
    return value.strip()


def clean_question(q: dict) -> dict:
    for key in ("categoryTitle", "subtopic", "stem"):
        q[key] = normalize_text(q[key])
    q["options"] = {letter: normalize_text(text) for letter, text in q["options"].items()}
    explanation = q["explanation"]
    explanation["answerText"] = normalize_text(explanation["answerText"])
    explanation["uraian"] = normalize_text(explanation["uraian"])
    explanation["alasan"] = normalize_text(explanation["alasan"])
    explanation["others"] = {
        letter: normalize_text(text) for letter, text in explanation["others"].items()
    }
    q.pop("quality", None)
    return q


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: python build_questions_js.py <questions.json> <questions.js>")
        return 1
    source = Path(sys.argv[1])
    target = Path(sys.argv[2])
    questions = json.loads(source.read_text(encoding="utf-8"))
    questions = [clean_question(q) for q in questions]
    js = (
        "// Generated from data/questions.json — do not edit by hand.\n"
        "// Source: Bank Soal PG Pemodelan dan Berpikir Sistem TI5003 (100 soal).\n"
        "window.QUESTION_BANK = "
        + json.dumps(questions, ensure_ascii=False, indent=2)
        + ";\n"
    )
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(js, encoding="utf-8")
    print(f"Wrote {len(questions)} questions to {target} ({target.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
