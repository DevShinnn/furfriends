"""v6 with and without the decoding guard (guard_decoding.py) on every saved v6 prompt with passages (2026-11-28).

    cd ai-server && python guard_eval.py            → results/v6guard/answers.jsonl (resumes where it stopped)
    then: npx vite-node scripts/v6-guard-compare.mjs  (the app's checks on both, counts, examples)

The prompts are the ones the saved v6 answers were written from, as the app built them:
  - benchmark: results/eval-prompts-v6cmp.jsonl, policy "evidence", with passages;
  - pet test: results/v6check/pets-full-final.jsonl;
  - the locked 100: results/v6check/v6-test100-prompts.jsonl, with passages.
Each prompt is answered twice on this computer's CPU, back to back with the same settings as api/ask.py (greedy,
repetition penalty 1.1, at most 260 new tokens): "before" (no guard, as live today) and "after" (the guard). Recorded:
the answer, seconds, new tokens, and why the guard stopped, if it did. Not the forced re-ask (api/ask.py
no_decline): one answer per prompt."""
import json
import os
import time

from guard_decoding import Guard, allowed_text
from onnx_chat import STOP, OnnxChat
from prompting import SYSTEM_PROMPT

R = "results"
OUT = os.path.join(R, "v6guard", "answers.jsonl")
MAX_NEW_TOKENS = 260   # api/ask.py


def prompts():
    rows = []
    for line in open(os.path.join(R, "eval-prompts-v6cmp.jsonl"), encoding="utf-8"):
        p = json.loads(line)
        if p["policy"] == "evidence" and p.get("sources"):
            rows.append(("benchmark", p))
    for line in open(os.path.join(R, "v6check", "pets-full-final.jsonl"), encoding="utf-8"):
        p = json.loads(line)
        if p.get("sources"):
            rows.append(("petTest", p))
    for line in open(os.path.join(R, "v6check", "v6-test100-prompts.jsonl"), encoding="utf-8"):
        p = json.loads(line)
        if p.get("sources"):
            rows.append(("test100", p))
    return rows


def run(chat, messages, guard=None):
    start, text, steps = time.perf_counter(), "", 0
    for text in chat.stream(messages, max_new_tokens=MAX_NEW_TOKENS, guard=guard):
        steps += 1
    return text.strip(), round(time.perf_counter() - start, 2), steps


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    done = {(r["set"], r["id"]) for r in map(json.loads, open(OUT, encoding="utf-8"))} if os.path.exists(OUT) else set()
    chat = OnnxChat.from_folder("exports/furfriends-rag-v6", threads=os.cpu_count() or 0)
    rows = prompts()
    print(f"{len(rows)} prompts, {len(done)} done", flush=True)
    with open(OUT, "a", encoding="utf-8") as f:
        for n, (kind, p) in enumerate(rows, 1):
            if (kind, p["id"]) in done:
                continue
            before, t0, k0 = run(chat, p["messages"])
            g = Guard(chat.tok, allowed_text(p["messages"], SYSTEM_PROMPT), STOP)
            after, t1, k1 = run(chat, p["messages"], g)
            f.write(json.dumps({"set": kind, "id": p["id"], "before": before, "beforeSeconds": t0, "beforeTokens": k0,
                                "after": after, "afterSeconds": t1, "afterTokens": k1, "stopped": g.stopped}, ensure_ascii=False) + "\n")
            f.flush()
            print(f"[{n}/{len(rows)}] {kind} {p['id']} before {t0}s/{k0} after {t1}s/{k1} {'STOPPED' if g.stopped else ''}", flush=True)


if __name__ == "__main__":
    main()
