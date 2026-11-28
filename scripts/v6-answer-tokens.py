"""How many tokens each saved v6 answer has, for the strict check's "stopped at the length cap" (2026-11-28).

    python scripts/v6-answer-tokens.py   → ai-server/results/v6check/tokens.json

The server stops v6 at 260 new tokens (api/ask.py MAX_NEW_TOKENS) and now says so (the app reads it as `capped`).
The saved answers don't record it, so here each answer is encoded again with v6's own tokenizer
(ai-server/exports/furfriends-rag-v6/tokenizer.json; not in git). An answer of 259 or more tokens counts as capped:
re-encoding the saved, trimmed text can come out a token short of what the model generated."""
import json
import os

from tokenizers import Tokenizer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
R = os.path.join(ROOT, "ai-server", "results")
tok = Tokenizer.from_file(os.path.join(ROOT, "ai-server", "exports", "furfriends-rag-v6", "tokenizer.json"))
n = lambda t: len(tok.encode(t, add_special_tokens=False).ids)

out = {"cap": 260, "cappedFrom": 259, "benchmark": {}, "petTest": {}, "test100": {}}
for r in json.load(open(os.path.join(R, "answer-eval-cmp-v6final-rescored.json"), encoding="utf-8"))["details"]["evidence"]:
    out["benchmark"][r["id"]] = n(r.get("answer") or "")
for line in open(os.path.join(R, "v6check", "answers-v6final.jsonl"), encoding="utf-8"):
    r = json.loads(line)
    out["petTest"][r["id"]] = n(r["answer"])
for line in open(os.path.join(R, "v6check", "v6-test100-answers.jsonl"), encoding="utf-8"):
    r = json.loads(line)
    out["test100"][r["id"]] = n(r["aiAnswer"])
json.dump(out, open(os.path.join(R, "v6check", "tokens.json"), "w", encoding="utf-8"), indent=1)
for k in ("benchmark", "petTest", "test100"):
    v = list(out[k].values())
    print(k, len(v), "answers; max", max(v), "tokens;", sum(x >= out["cappedFrom"] for x in v), "at 259 or more")
