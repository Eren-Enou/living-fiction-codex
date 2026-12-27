"""A list typed by hand, one chapter to a line: "12 | The Bridge | https://example.com/12 | My note".

Everything after the number is optional. A link may stand in any place. Tabs work instead of bars, so
rows can be pasted from a spreadsheet.
"""

import re

from ..db import Invalid
from .draft import Draft


def read(content):
    drafts, errors = [], []
    for i, line in enumerate(content.splitlines(), 1):
        if not line.strip():
            continue
        first, *rest = (part.strip() for part in line.split("\t" if "\t" in line else "|"))
        match = re.fullmatch(r"(?:chapter\s+|ch\.?\s+)?(\d{1,7})\.?", first, re.IGNORECASE)
        links = [p for p in rest if re.match(r"https?://", p, re.IGNORECASE)]
        words = [p for p in rest if p not in links]
        if not match:
            errors.append(f"Line {i} does not start with a chapter number.")
        elif len(links) > 1:
            errors.append(f"Line {i} has more than one link.")
        else:
            drafts.append(Draft(int(match[1]), words[0] if words else "", "", "".join(links),
                                " | ".join(w for w in words[1:] if w)))
    if errors:
        raise Invalid("Some lines could not be read.", errors[:50])
    return drafts
