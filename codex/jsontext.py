"""Reading JSON that came from outside, with limits that do not depend on the Python version.

json.loads reports deep nesting as RecursionError or JSONDecodeError, or accepts it, depending on the
interpreter. Depth is therefore counted here, before decoding.
"""

import json
import re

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


# Strings are matched whole, so brackets inside them do not count. Possessive, so it cannot backtrack.
_TOKEN = re.compile(r'"(?:[^"\\]|\\.)*+(?:"|\Z)|[\[{]|[\]}]', re.DOTALL)


def _too_deep(raw, start):
    depth = 0
    for token in _TOKEN.finditer(raw, start):
        c = token.group()[0]
        if c in "[{":
            depth += 1
            if depth > MAX_DEPTH:
                return True
        elif c in "]}":
            depth -= 1
            if depth <= 0:
                return False
    return False
    return False
