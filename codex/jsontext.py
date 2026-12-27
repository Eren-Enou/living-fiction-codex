"""Reading JSON that came from outside, with limits that do not depend on the Python version.

json.loads reports deep nesting as RecursionError or JSONDecodeError, or accepts it, depending on the
interpreter. Depth is therefore counted here, before decoding.
"""

import json

from .db import Invalid

MAX_DEPTH = 32  # The deepest valid document, a "replaces" item, is 5 levels down.


def decode(raw, start=0):
    """Decode the JSON value that begins at `start`, ignoring anything after it."""
    if _too_deep(raw, start):
        raise Invalid(f"The JSON is nested too deeply. The limit is {MAX_DEPTH} levels.")
    try:
        return json.JSONDecoder().raw_decode(raw, start)[0]
    except json.JSONDecodeError as problem:
        raise Invalid(f"The JSON is broken near line {problem.lineno}: {problem.msg}. It may have been "
                      "cut off.") from None
    except ValueError:  # For example a number with thousands of digits.
        raise Invalid("The JSON contains a value that cannot be read.") from None


def _too_deep(raw, start):
    depth, quoted, escaped = 0, False, False
    for i in range(start, len(raw)):
        c = raw[i]
        if escaped:
            escaped = False
        elif quoted:
            if c == "\\":
                escaped = True
            elif c == '"':
                quoted = False
        elif c == '"':
            quoted = True
        elif c in "[{":
            depth += 1
            if depth > MAX_DEPTH:
                return True
        elif c in "]}":
            depth -= 1
            if depth <= 0:
                return False
    return False
