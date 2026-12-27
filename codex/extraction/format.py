"""The proposal format, version 1. Documented for people in docs/EXTRACTION.md.

FIELDS defines the format once: the published JSON schema and the parser are both derived from it.
This module checks shape only. Whether references make sense in a given world is review.py's job.
"""

import json

from ..authoring import CHOICES, KINDS, LINK_MODES
from ..db import Invalid

FORMAT, VERSION = "codex-proposals", 1
MAX_RECORDS, MAX_TEXT, MAX_KEY = 500, 4000, 60

_KEY = ("key", "Short name for this record, so others in this response can refer to it")
_BASIS = ("basis", "narrative: the text states it. interpretation: inferred. theory: speculation")
_QUOTE = ("text", "Short passage that supports this")
_REPLACES = ("replaces", "Earlier records this one affects")

# section: (proposal kind, {field: (type, description, required)})
FIELDS = {
    "entities": ("entity", {
        "key": (*_KEY, True), "kind": ("kind", "What it is", True),
        "name": ("text", "Name used in the text", True),
        "description": ("text", "What this chapter shows about it", False), "quote": (*_QUOTE, False)}),
    "names": ("name", {
        "key": (*_KEY, False), "entry": ("ref", "Who or what has this name", True),
        "name": ("text", "The new name or alias", True),
        "main": ("flag", "True if this replaces the main name", False), "quote": (*_QUOTE, False)}),
    "facts": ("fact", {
        "key": (*_KEY, False), "entry": ("ref", "Who or what this is about", True),
        "label": ("text", "Short label, such as occupation. Use resolution to solve a mystery", True),
        "text": ("text", "The fact", True), "basis": (*_BASIS, True), "quote": (*_QUOTE, False),
        "replaces": (*_REPLACES, False)}),
    "relationships": ("relationship", {
        "key": (*_KEY, False), "from": ("ref", "First entry", True),
        "label": ("text", "Reads as: from, label, to. Such as ally of", True),
        "to": ("ref", "Second entry", True), "detail": ("text", "Extra detail", False),
        "basis": (*_BASIS, True), "quote": (*_QUOTE, False), "replaces": (*_REPLACES, False)}),
    "identities": ("identity", {
        "key": (*_KEY, False), "entry": ("ref", "The disguise or lesser-known identity", True),
        "is": ("ref", "Who it really is", True), "basis": (*_BASIS, True), "quote": (*_QUOTE, False),
        "replaces": (*_REPLACES, False)}),
}


def schema():
    """JSON Schema for a response."""
    types = {
        "text": {"type": "string", "maxLength": MAX_TEXT},
        "key": {"type": "string", "maxLength": MAX_KEY},
        "flag": {"type": "boolean"},
        "kind": {"enum": list(KINDS)},
        "basis": {"enum": list(CHOICES["basis"])},
        "ref": {"type": ["integer", "string"]},
        "replaces": {"type": "array", "items": {
            "type": "object", "required": ["record", "how"], "additionalProperties": False,
            "properties": {"record": {"type": ["integer", "string"]}, "how": {"enum": list(LINK_MODES)}}}},
    }
    sections = {
        section: {"type": "array", "items": {
            "type": "object", "additionalProperties": False,
            "required": [f for f, (_, _, required) in fields.items() if required],
            "properties": {f: {**types[kind], "description": about}
                           for f, (kind, about, _) in fields.items()}}}
        for section, (_, fields) in FIELDS.items()}
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object",
        "required": ["format", "version", "fiction", "chapter"], "additionalProperties": False,
        "properties": {"format": {"const": FORMAT}, "version": {"const": VERSION},
                       "fiction": {"type": "string"}, "chapter": {"type": "integer"}, **sections}}


def parse(raw, fiction, chapter):
    """Turn a response into [{key, kind, data}] and a list of ignored fields.

    Raises Invalid with every problem found, so they can be fixed together.
    """
    document = _json(raw) if isinstance(raw, str) else raw
    if not isinstance(document, dict):
        raise Invalid("The response must be a JSON object.")
    if document.get("format") != FORMAT:
        raise Invalid(f"This is not a Codex extraction response: “format” should be “{FORMAT}”.")
    if document.get("version") != VERSION:
        raise Invalid(f"This response uses a format version this app cannot read. It reads version {VERSION}.")
    if _plain(document.get("fiction")) != _plain(fiction):
        raise Invalid("This response was made for a different fiction. Its references would point to the "
                      "wrong entries here.")
    if document.get("chapter") != chapter or isinstance(document.get("chapter"), bool):
        raise Invalid(f"This response was made for a different chapter, not chapter {chapter}.")

    errors, ignored, records = [], [], []
    known = {"format", "version", "fiction", "chapter", *FIELDS}
    ignored += [str(k)[:60] for k in document if k not in known]
    for section, (kind, fields) in FIELDS.items():
        rows = document.get(section) or []
        if not isinstance(rows, list):
            errors.append(f"{section} must be a list.")
            continue
        for i, row in enumerate(rows):
            where = f"{section}[{i}]"
            if not isinstance(row, dict):
                errors.append(f"{where} must be an object.")
                continue
            ignored += [f"{where}.{str(k)[:60]}" for k in row if k not in fields]
            values = {}
            for field, (type_, _, required) in fields.items():
                try:
                    values[field] = _value(type_, row.get(field), required)
                except ValueError as problem:
                    errors.append(f"{where}.{field} {problem}")
            values.setdefault("key", None)
            records.append({"key": values["key"] or f"{kind}-{i + 1}", "kind": kind, "where": where,
                            "data": _normal(kind, values, chapter)})
    if len(records) > MAX_RECORDS:
        errors.append(f"There are {len(records)} proposals. The most accepted at once is {MAX_RECORDS}.")
    seen = set()
    for r in records:
        if r["key"] in seen:
            errors.append(f"{r['where']}.key “{r['key']}” is used more than once.")
        seen.add(r["key"])
    if errors:
        raise Invalid(f"The response has {len(errors)} problem{'s' if len(errors) > 1 else ''}. "
                      "Nothing was imported.", errors[:50])
    if not records:
        raise Invalid("The response contains no proposals.")
    return records, ignored


def clean(kind, data, chapter):
    """Validate stored-form data after the reader edits it."""
    if not isinstance(data, dict):
        raise Invalid("The edit must be a JSON object.")

    def get(field, type_, label, required=False):
        try:
            return _value(type_, data.get(field), required)
        except ValueError as problem:
            raise Invalid(f"{label} {problem}") from None

    known_from = data.get("known_from")
    if isinstance(known_from, bool) or not isinstance(known_from, int) or not 0 <= known_from <= chapter:
        raise Invalid(f"The chapter must be between 0 and {chapter}, the chapter this came from.")
    out = {"known_from": known_from, "quote": get("quote", "text", "The quote")}
    if kind == "entity":
        existing = data.get("existing")
        if existing is not None and (isinstance(existing, bool) or not isinstance(existing, int)):
            raise Invalid("Choose an existing entry.")
        return {**out, "kind": get("kind", "kind", "The kind", True), "existing": existing,
                "name": get("name", "text", "The name", True),
                "description": get("description", "text", "The description")}
    out["subject"] = _ref(data.get("subject"), "Choose who or what this is about.")
    if kind == "name":
        if data.get("predicate") not in ("primary", "alias"):
            raise Invalid("A name is either primary or an alias.")
        return {**out, "predicate": data["predicate"], "value": get("value", "text", "The name", True)}
    if kind != "fact":
        out["object"] = _ref(data.get("object"), "Choose the other entry.")
    if kind != "identity":
        out["predicate"] = get("predicate", "text", "The label", True)
        out["value"] = get("value", "text", "The text", kind == "fact")
    out["basis"] = get("basis", "basis", "The basis", True)
    links = data.get("links") or []
    if not isinstance(links, list):
        raise Invalid("Links must be a list.")
    out["links"] = []
    for link in links:
        if not isinstance(link, dict) or link.get("mode") not in LINK_MODES:
            raise Invalid("Choose how the two records relate.")
        out["links"].append({**_ref(link, "Choose which record is affected.", "record"), "mode": link["mode"]})
    return out


def _json(raw):
    """Read JSON even if an assistant wrapped it in a code fence or a sentence."""
    start = raw.find("{")
    if start < 0:
        raise Invalid("No JSON was found. Paste the assistant's whole response.")
    try:
        return json.JSONDecoder().raw_decode(raw[start:])[0]
    except json.JSONDecodeError as problem:
        line = raw[:start].count("\n") + problem.lineno
        raise Invalid(f"The JSON is broken near line {line}: {problem.msg}. It may have been cut off; "
                      "ask the assistant to send it again.") from None
    except RecursionError:
        raise Invalid("The JSON is nested too deeply.") from None


def _plain(value):
    return "".join(c for c in value.casefold() if c.isalnum()) if isinstance(value, str) else None


def _is_id(value):
    return isinstance(value, int) and not isinstance(value, bool) and 0 < value < 2**63


def _value(type_, value, required=False):
    missing = value is None or (isinstance(value, str) and not value.strip()) or value == []
    if missing:
        if required:
            raise ValueError("is required.")
        return {"text": "", "flag": False, "replaces": []}.get(type_)
    if type_ == "text":
        if not isinstance(value, str):
            raise ValueError("must be text.")
        if len(value) > MAX_TEXT:
            raise ValueError(f"is longer than {MAX_TEXT} characters.")
        return value.strip()
    if type_ == "key":
        if not isinstance(value, str) or len(value) > MAX_KEY:
            raise ValueError(f"must be text of at most {MAX_KEY} characters.")
        return value.strip()
    if type_ == "flag":
        if not isinstance(value, bool):
            raise ValueError("must be true or false.")
        return value
    if type_ in ("kind", "basis"):
        choices = KINDS if type_ == "kind" else CHOICES["basis"]
        if value not in choices:
            raise ValueError(f"must be one of: {', '.join(choices)}.")
        return value
    if type_ == "ref":
        if _is_id(value):
            return {"id": value}
        if isinstance(value, str) and len(value) <= MAX_TEXT:
            return {"name": value.strip()}
        raise ValueError("must be an entry id, a key, or a name.")
    if type_ == "replaces":
        if not isinstance(value, list):
            raise ValueError("must be a list.")
        links = []
        for item in value:
            if not isinstance(item, dict) or item.get("how") not in LINK_MODES:
                raise ValueError(f"needs “how” to be one of: {', '.join(LINK_MODES)}.")
            record = item.get("record")
            if not _is_id(record) and not (isinstance(record, str) and record.strip()):
                raise ValueError("needs “record” to be a record id or a key from this response.")
            links.append({"record" if _is_id(record) else "key": record, "mode": item["how"]})
        return links
    raise AssertionError(type_)


def _normal(kind, v, chapter):
    data = {"known_from": chapter, "quote": v.get("quote")}
    if kind == "entity":
        return {**data, "kind": v.get("kind"), "name": v.get("name"),
                "description": v.get("description"), "existing": None}
    data["subject"] = v.get("from") if kind == "relationship" else v.get("entry")
    if kind == "name":
        return {**data, "predicate": "primary" if v.get("main") else "alias", "value": v.get("name")}
    if kind != "fact":
        data["object"] = v.get("to") if kind == "relationship" else v.get("is")
    if kind != "identity":
        data["predicate"] = v.get("label")
        data["value"] = v.get("text") if kind == "fact" else v.get("detail")
    return {**data, "basis": v.get("basis"), "links": v.get("replaces")}


def _ref(value, message, id_field="id"):
    """A reference in stored form: an id, a key in the same batch, or a name still to be settled."""
    if isinstance(value, dict):
        if _is_id(value.get(id_field)):
            return {id_field: value[id_field]}
        for field in ("key", "name") if id_field == "id" else ("key",):
            if isinstance(value.get(field), str) and value[field].strip():
                return {field: value[field].strip()[:MAX_TEXT]}
    raise Invalid(message)
