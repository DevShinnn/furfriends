"""v8 plan, A2 decision 4 (2026-11-27): which test questions have a near-copy in v6's or v7's training questions.

    python near_copy_check.py     → results/near-copies.json

A test question has a near-copy when a training example's question is within cosine 0.85 of it (the same limit as
a2_questions.py), with all-MiniLM-L6-v2 (the app's search model) on the text the app's search sees: Taglish words
turned into English first (scripts/with-english.mjs). A multi-turn case is compared as all its owner turns together,
against each training example's owner turns together.

Tests: the benchmark (data/retrieval_eval.jsonl; the 99 scored = all 112 minus the 13 left out of the v6/v7 scores)
and the pet test (68 prompts in results/pets/pets-full-final.jsonl, 32 different questions). Training: every example
in data/rag_train_v6.jsonl and data/rag_train_v7.jsonl. The "clean" subset of a test has no near-copy in either.
In A6 each test is reported on the full set and the clean subset side by side; the go-live bar stays on the full sets.
"""
import json
import os
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
NEAR = 0.85
SKIPPED = set("r11,r20,r30,r32,m03,m08,m09,f02,f03,f06,f07,f12,w04".split(","))   # left out of the v6/v7 benchmark scores


def jsonl(p):
    return [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]


def english(texts):
    """The app's withEnglish on each text, so Taglish is compared as search sees it."""
    out = subprocess.run(["node", str(ROOT / "scripts" / "with-english.mjs")], input=json.dumps(texts), capture_output=True,
                         text=True, encoding="utf-8", check=True, cwd=ROOT)
    return json.loads(out.stdout)


def owner_turns(messages):
    return "\n".join(m["content"] for m in messages if m["role"] == "user")


def main():
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    from sentence_transformers import SentenceTransformer
    model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
    embed = lambda texts: model.encode(english(texts), batch_size=128, normalize_embeddings=True, show_progress_bar=False)

    bench = [{"id": r["id"], "text": "\n".join(r["turns"]), "scored": r["id"] not in SKIPPED} for r in jsonl(HERE / "data" / "retrieval_eval.jsonl")]
    pets = [{"id": p["id"], "question": p["q"], "text": owner_turns(p["messages"])} for p in jsonl(HERE / "results" / "pets" / "pets-full-final.jsonl")]
    train = {}
    for v in ["v6", "v7"]:
        texts = sorted({owner_turns(r["messages"]) for r in jsonl(HERE / "data" / f"rag_train_{v}.jsonl")})
        train[v] = (texts, embed(texts))

    def check(cases):
        emb = embed([c["text"] for c in cases])
        for v, (texts, temb) in train.items():
            sims = emb @ temb.T
            for c, row in zip(cases, sims):
                j = int(row.argmax())
                c[v] = {"score": round(float(row[j]), 3), "nearest": texts[j]}
        for c in cases:
            c["nearCopy"] = c["v6"]["score"] >= NEAR or c["v7"]["score"] >= NEAR
        return cases

    check(bench)
    check(pets)
    scored = [c for c in bench if c["scored"]]
    count = lambda cs, f: sum(1 for c in cs if f(c))
    summary = {
        "benchmark (99 scored)": {"questions": len(scored), "nearCopyV6": count(scored, lambda c: c["v6"]["score"] >= NEAR),
                                  "nearCopyV7": count(scored, lambda c: c["v7"]["score"] >= NEAR), "clean": count(scored, lambda c: not c["nearCopy"])},
        "benchmark (all 112)": {"questions": len(bench), "nearCopyV6": count(bench, lambda c: c["v6"]["score"] >= NEAR),
                                "nearCopyV7": count(bench, lambda c: c["v7"]["score"] >= NEAR), "clean": count(bench, lambda c: not c["nearCopy"])},
        "pet test (68 prompts)": {"questions": len(pets), "nearCopyV6": count(pets, lambda c: c["v6"]["score"] >= NEAR),
                                  "nearCopyV7": count(pets, lambda c: c["v7"]["score"] >= NEAR), "clean": count(pets, lambda c: not c["nearCopy"]),
                                  "differentQuestions": len({c["question"] for c in pets}),
                                  "differentQuestionsWithNearCopy": len({c["question"] for c in pets if c["nearCopy"]})},
    }
    out = {
        "made": "2026-11-27", "limit": NEAR, "model": "sentence-transformers/all-MiniLM-L6-v2 on withEnglish(text)",
        "training": {v: f"data/rag_train_{v}.jsonl: {len(t[0])} different owner questions" for v, t in train.items()},
        "summary": summary,
        "cleanIds": {"benchmark": [c["id"] for c in scored if not c["nearCopy"]], "petTest": [c["id"] for c in pets if not c["nearCopy"]]},
        "benchmark": bench, "petTest": pets,
    }
    (HERE / "results" / "near-copies.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"training": out["training"], "summary": summary}, indent=1))


if __name__ == "__main__":
    main()
