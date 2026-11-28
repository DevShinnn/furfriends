"""v8 plan (2026-11-28): the clean subsets of the locked 100-question test (data/a2/test_real_100.jsonl), made the same
way as near_copy_check.py makes them for the benchmark and the pet test.

    python near_copy_100.py     → results/near-copies-100.json

A question has a near-copy when a training question is within cosine 0.85 of it (all-MiniLM-L6-v2 on the text the
app's search sees, Taglish turned into English first). "clean": no near-copy in v6's or v7's training questions.
"clean and not near the library": also not within 0.85 of a library question or an "other way of asking".
Also counted, for information: near-copies among v8-draft's and v8-draft-2's training prompts (the 100 were kept out of
both, and the A2 pool drops questions close to a test question, so these should be 0)."""
import json
import os

from near_copy_check import HERE, LIBRARY_DEFINITIONS, NEAR, english, jsonl, owner_turns


def main():
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    from sentence_transformers import SentenceTransformer
    model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
    embed = lambda texts: model.encode(english(texts), batch_size=128, normalize_embeddings=True, show_progress_bar=False)

    cases = [{"id": r["id"], "text": r["text"]} for r in jsonl(HERE / "data" / "a2" / "test_real_100.jsonl")]
    train = {}
    for v in ["v6", "v7"]:
        texts = sorted({owner_turns(r["messages"]) for r in jsonl(HERE / "data" / f"rag_train_{v}.jsonl")})
        train[v] = (texts, embed(texts))
    for v, folder in [("v8-draft", "v8draft"), ("v8-draft-2", "v8draft2")]:
        texts = sorted({m["question"] for m in jsonl(HERE / "data" / folder / "groups.jsonl") if m["kind"] in ("answer", "nearMiss")})
        train[v] = (texts, embed(texts))
    lib = json.load(open(HERE.parent / "public" / "knowledge" / "index.json", encoding="utf-8"))["entries"]
    library = {"libraryPhrasing": [e["ask"] for e in lib if e.get("ask")],
               "libraryQuestion": [e["q"] for e in lib if not e.get("of") and e.get("kind") == "qa"]}
    library = {k: (v, embed(v)) for k, v in library.items()}

    emb = embed([c["text"] for c in cases])
    for name, (texts, temb) in {**train, **library}.items():
        sims = emb @ temb.T
        for c, row in zip(cases, sims):
            j = int(row.argmax())
            c[name] = {"score": round(float(row[j]), 3), "nearest": texts[j]}
    near = lambda c, k: c[k]["score"] >= NEAR
    for c in cases:
        c["nearCopy"] = near(c, "v6") or near(c, "v7")
        c["nearLibrary"] = near(c, "libraryPhrasing") or near(c, "libraryQuestion")
    summary = {"questions": len(cases), **{f"nearCopy {k}": sum(near(c, k) for c in cases) for k in [*train, *library]},
               "clean": sum(not c["nearCopy"] for c in cases), "cleanAndNotNearLibrary": sum(not c["nearCopy"] and not c["nearLibrary"] for c in cases)}
    out = {"made": "2026-11-28", "limit": NEAR, "model": "sentence-transformers/all-MiniLM-L6-v2 on withEnglish(text)",
           "test": "data/a2/test_real_100.jsonl (locked 2026-11-28)", "libraryDefinitions": LIBRARY_DEFINITIONS, "summary": summary,
           "cleanIds": [c["id"] for c in cases if not c["nearCopy"]],
           "cleanAndNotNearLibraryIds": [c["id"] for c in cases if not c["nearCopy"] and not c["nearLibrary"]], "cases": cases}
    (HERE / "results" / "near-copies-100.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
