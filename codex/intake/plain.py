"""Plain text with a heading line before every chapter.

A heading is a line holding only "Chapter 12", optionally followed by a separator and a title:
"Chapter 12: The Bridge", "## Chapter 12 - The Bridge", "=== Chapter 12 ===". A sentence that merely
starts with those words is not a heading, because it has no separator.
"""

import re

from ..db import Invalid
from .draft import Draft

HEADING = re.compile(r"[ \t]*(?:#{1,6}|={2,})?[ \t]*chapter[ \t]+(\d{1,7})[ \t]*(?:[:.\-–—|][ \t]*(.{0,300}?))?[ \t]*={0,}[ \t]*",
                     re.IGNORECASE)


def heading(line):
    """(number, title), or None if the line is not a chapter heading."""
    match = HEADING.fullmatch(line)
    return (int(match[1]), (match[2] or "").strip()) if match else None


def read(content):
    drafts, current, lines, before = [], None, [], []
    for line in content.lstrip("\ufeff").splitlines():
        found = heading(line) if len(line) < 400 else None
        if found is None:
            (before if current is None else lines).append(line)
            continue
        if current is not None:
            drafts.append(Draft(*current, body="\n".join(lines).strip()))
        current, lines = found, []
    if current is None:
        raise Invalid("No chapter headings were found.", [
            "Put a line such as “Chapter 12: The Bridge” before the text of each chapter."])
    drafts.append(Draft(*current, body="\n".join(lines).strip()))
    if "".join(before).strip():
        raise Invalid("There is text before the first chapter heading, so it is unclear where it belongs.",
                      ["Add a heading above it, or remove it."])
    return drafts
