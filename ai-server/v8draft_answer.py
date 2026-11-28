"""v8-draft sprint (2026-11-28): runs v8-draft on the test prompts on this computer's CPU (no GPU needed: it only
writes a few numbers per prompt). Offline: the base model comes from the local Hugging Face cache.

  python ai-server/v8draft_answer.py                       (after unzipping v8-draft-adapter.zip into adapters/v8-draft)
     -> results/v8draft/test_numbers.jsonl   { id, kind, reply }, then:
  npx vite-node scripts/v8draft-replies.mjs v8draft ai-server/results/v8draft/test_numbers.jsonl

Greedy, at most 12 new tokens, the prompts exactly as in training (data/v8draft/colab/test_prompts.jsonl). If it stops,
run it again: prompts already answered are kept."""
import json
import os
import time

os.environ.setdefault("HF_HUB_OFFLINE", "1")
import torch  # noqa: E402
from peft import PeftModel  # noqa: E402
from transformers import AutoModelForCausalLM, AutoTokenizer  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = "Qwen/Qwen2.5-0.5B-Instruct"
ADAPTER = os.environ.get("V8DRAFT_ADAPTER", os.path.join(HERE, "adapters", "v8-draft"))
PROMPTS = os.environ.get("V8DRAFT_PROMPTS", os.path.join(HERE, "data", "v8draft", "colab", "test_prompts.jsonl"))
OUT = os.environ.get("V8DRAFT_OUT", os.path.join(HERE, "results", "v8draft", "test_numbers.jsonl"))


def main():
    torch.set_num_threads(os.cpu_count() or 4)
    tok = AutoTokenizer.from_pretrained(BASE)   # LoRA doesn't change the tokenizer
    tok.padding_side = "left"
    base = AutoModelForCausalLM.from_pretrained(BASE, dtype=torch.float32)
    # V8DRAFT_ADAPTER=none: the base model alone, for a dry run of the pipeline before the adapter exists.
    model = (base if ADAPTER == "none" else PeftModel.from_pretrained(base, ADAPTER)).eval()
    rows = [json.loads(l) for l in open(PROMPTS, encoding="utf-8") if l.strip()]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    done = {json.loads(l)["id"] for l in open(OUT, encoding="utf-8")} if os.path.exists(OUT) else set()
    todo = [r for r in rows if r["id"] not in done][: int(os.environ.get("V8DRAFT_LIMIT", "100000"))]
    print(f"{len(done)} done, {len(todo)} to go")
    start = time.time()
    with open(OUT, "a", encoding="utf-8") as f:
        for i in range(0, len(todo), 8):
            batch = todo[i:i + 8]
            texts = [tok.apply_chat_template(r["messages"], tokenize=False, add_generation_prompt=True) for r in batch]
            enc = tok(texts, return_tensors="pt", padding=True)
            with torch.no_grad():
                gen = model.generate(**enc, max_new_tokens=12, do_sample=False)
            for r, g in zip(batch, gen):
                reply = tok.decode(g[enc["input_ids"].shape[1]:], skip_special_tokens=True).strip()
                f.write(json.dumps({"id": r["id"], "kind": r["kind"], "reply": reply}) + "\n")
            f.flush()
            print(f"{len(done) + i + len(batch)}/{len(rows)} {time.time() - start:.0f}s", flush=True)


if __name__ == "__main__":
    main()
