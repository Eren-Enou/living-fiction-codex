"""Prepared extractions for the synthetic stories, so the whole pipeline runs without any model.

It recognises only the exact text of its own chapters. It does not understand language.
"""

import json
from pathlib import Path

from ..db import Invalid
from .format import FORMAT, VERSION

STORY = Path(__file__).parent.parent / "sources" / "salvage_rights.json"


def load_story():
    return json.loads(STORY.read_text(encoding="utf-8"))


class FixtureExtractor:
    name, origin = "demo extractor", "import"

    def __init__(self):
        self._responses = {_words(c["text"]): c["response"] for c in load_story()["chapters"]}

    def recognises(self, text):
        return _words(text) in self._responses

    def extract(self, request):
        if not self.recognises(request.text):
            raise Invalid("The demo extractor only knows the unedited chapters of its own story.")
        response = json.loads(json.dumps(self._responses[_words(request.text)]))
        for rows in response.values():
            for row in rows:
                for link in row.get("replaces", ()):
                    if isinstance(link["record"], dict):
                        link["record"] = _find(request.context, link["record"])
        return {"format": FORMAT, "version": VERSION, "fiction": request.fiction,
                "chapter": request.chapter, **response}


def _find(context, wanted):
    """Fixtures cannot know record ids in advance, so they name the entry and label instead."""
    ids = {e["id"] for e in context["entries"] if e["name"] == wanted["entry"]}
    ids |= {s["id"] for e in context["entries"] for s in e.get("same_as", ()) if s["name"] == wanted["entry"]}
    for r in context["records"]:
        if r["entry"] in ids and r["type"] == wanted.get("type", r["type"]) \
                and r.get("label") == wanted.get("label", r.get("label")):
            return r["record"]
    raise Invalid(f"This chapter builds on an earlier record about {wanted['entry']} that is not in the "
                  "codex now. Accept the earlier chapters first. If this chapter is already accepted, "
                  "there is nothing to add.")


def _words(text):
    return " ".join(text.split())
