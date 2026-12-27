# Extraction with a local model

Optional and off by default. Without it, everything works by copy and paste.

```powershell
uv run python -m codex --local-model NAME
```

`NAME` is a model already installed in [Ollama](https://ollama.com) on this computer. A chapter page then
offers *Run local model*. Replies go through the same checks and review queue as any other. Options:
`--local-url` (default `http://127.0.0.1:11434`) and `--local-context` (default 16,384 tokens).

## What it guarantees

- **Only this computer is contacted**: other hosts, proxies and redirects are refused.
- **Cloud models are refused.** Ollama can pass requests to models on its own servers. Names containing
  `cloud`, and models Ollama lists with a remote host, are rejected before any text is sent. This relies
  on what Ollama reports; to rule it out, also set `OLLAMA_NO_CLOUD=1` for Ollama itself.
- **Nothing is downloaded.** If the model is not installed, the app says so.
- **Nothing is cut silently.** A request that may not fit is refused, with the size it needs.

## What to expect

**This has been tested against a stand-in server, not a real model.** What follows is an estimate.

- Hardware: a model of about 8 billion parameters, compressed to 4 bits, takes roughly 5 GB of memory,
  plus room for the context. That is tight on an 8 GB graphics card, and slow without one.
- Quality: small models miss developments, confuse who did what, and mark guesses as facts more than large
  ones. The reply always has the right shape, which does not make it right. Review it all.
- Size: a request in a young story is about 2,000 tokens plus the chapter. In the 500-chapter benchmark it
  is about 15,000, which needs a larger `--local-context`.

No library was added: Ollama has a small HTTP API and Python can call it. Running a model inside this app
would need large native packages, so it was not considered further.
