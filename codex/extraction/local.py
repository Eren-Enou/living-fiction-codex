"""Optional extraction by a model running on this computer, through Ollama. Off unless configured.

    python -m codex --local-model NAME

Only a server on this computer is contacted, and only when the reader presses the button. Ollama can
also pass requests on to models in its cloud, so before any story text is sent the server must list the
model as installed here. Nothing is downloaded. See docs/LOCAL_MODELS.md.
"""

import json
import re
import urllib.error
import urllib.request
from urllib.parse import urlsplit

from ..db import Invalid
from .assistant import write_prompt
from .format import schema

ANSWER_TOKENS = 4096


class LocalModel:
    origin = "ai"

    def __init__(self, model, url="http://127.0.0.1:11434", context=16384, timeout=900):
        parts = urlsplit(url)
        if parts.scheme != "http" or parts.hostname not in ("127.0.0.1", "localhost", "::1"):
            raise ValueError("A local model must be on this computer: use http://127.0.0.1:PORT.")
        if not model or "cloud" in model.casefold():
            raise ValueError("Cloud models are not local: story text would leave this computer.")
        self.model, self.url, self.context, self.timeout = model, url.rstrip("/"), context, timeout
        self.name = f"local model {model}"
        # No proxy and no redirects, either of which could carry the request elsewhere.
        self._opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect)

    def recognises(self, _text):
        return True

    def extract(self, request):
        prompt = write_prompt(request)
        # English averages about four characters a token. Three leaves room for names and JSON.
        needed = len(prompt) // 3 + ANSWER_TOKENS
        if needed > self.context:
            raise Invalid(f"This chapter needs about {needed:,} tokens, more than the {self.context:,} the local model "
                          "is set to use. Use a larger --local-context, a shorter excerpt, or an assistant.")
        self._require_installed()
        answer = self._call("/api/chat", {
            "model": self.model, "stream": False, "format": _simple(schema()),
            "messages": [{"role": "user", "content": prompt}],
            "options": {"temperature": 0, "num_ctx": self.context, "num_predict": ANSWER_TOKENS}})
        if answer.get("done_reason") == "length":
            raise Invalid("The local model ran out of room before finishing. Try a shorter excerpt.")
        message = answer.get("message")
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise Invalid("The local model gave no answer.")
        return re.sub(r"<think>.*?</think>", "", content, flags=re.DOTALL)

    def _require_installed(self):
        models = self._call("/api/tags").get("models")
        wanted = self.model if ":" in self.model else f"{self.model}:latest"
        found = next((m for m in models if isinstance(m, dict) and wanted in (m.get("name"), m.get("model"))),
                     None) if isinstance(models, list) else None
        if found is None:
            raise Invalid(f"Ollama does not have {self.model} installed. Nothing was sent.")
        if found.get("remote_host") or found.get("remote_model") or "cloud" in str(found.get("name")).casefold():
            raise Invalid(f"{self.model} runs in Ollama's cloud, not on this computer. Nothing was sent.")

    def _call(self, path, body=None):
        request = urllib.request.Request(
            self.url + path, None if body is None else json.dumps(body).encode(),
            {"Content-Type": "application/json"})
        try:
            with self._opener.open(request, timeout=self.timeout if body else 10) as response:
                answer = json.loads(response.read(20_000_000))
        except TimeoutError:
            raise Invalid("The local model took too long to answer.") from None
        except urllib.error.HTTPError as problem:
            raise Invalid(f"The local model server refused the request ({problem.code}).") from None
        except (OSError, ValueError, RecursionError):
            raise Invalid("The local model server is not answering. Check that Ollama is running.") from None
        if not isinstance(answer, dict):
            raise Invalid("The local model server gave an answer this app does not understand.")
        return answer


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


def _simple(value):
    """The schema without parts that only describe it, which model servers may not accept."""
    if isinstance(value, dict):
        return {k: _simple(v) for k, v in value.items() if k not in ("$schema", "description", "maxLength")}
    return value
