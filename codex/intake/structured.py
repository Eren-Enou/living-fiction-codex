"""Chapters as JSON: {"format": "codex-chapters", "version": 1, "chapters": [{"number": 1, ...}]}"""

from ..db import Invalid
from ..jsontext import decode
from .draft import Draft

FIELDS = {"title": "title", "text": "body", "url": "source_url", "note": "note"}


def read(content):
    start = content.find("{")
    document = decode(content, start) if start >= 0 else None
    if not isinstance(document, dict) or document.get("format") != "codex-chapters":
        raise Invalid("This is not a Codex chapter file: “format” should be “codex-chapters”.")
    if document.get("version") != 1:
        raise Invalid("This file uses a version this app cannot read. It reads version 1.")
    rows = document.get("chapters")
    if not isinstance(rows, list):
        raise Invalid("“chapters” must be a list.")
    drafts, errors = [], []
    for i, row in enumerate(rows):
        where = f"chapters[{i}]"
        if not isinstance(row, dict):
            errors.append(f"{where} must be an object.")
            continue
        number, values = row.get("number"), {}
        if number is not None and (isinstance(number, bool) or not isinstance(number, int) or number < 0):
            errors.append(f"{where}.number must be a whole number, 0 or higher.")
        for name, field in FIELDS.items():
            value = row.get(name) or ""
            if not isinstance(value, str):
                errors.append(f"{where}.{name} must be text.")
                value = ""
            values[field] = value.strip()
        errors += [f"{where}.{str(k)[:60]} is not a known field." for k in row if k != "number" and k not in FIELDS]
        drafts.append(Draft(number, **values))
    if errors:
        raise Invalid(f"The file has {len(errors)} problem{'s' if len(errors) > 1 else ''}.", errors[:50])
    return drafts
