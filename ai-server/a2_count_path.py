"""v8 plan, Decisions 12: how the real-question count went from 7,934 (first A2 build) to 7,910 (commit 35b3598), one
change at a time, with a2_questions.py's own functions.

    python a2_count_path.py     → data/a2/count_path.json (pick_test works on a temporary copy of test_screen.csv)
"""
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("HF_HUB_OFFLINE", "1")
import a2_questions as a2
from sentence_transformers import SentenceTransformer

TMP = Path(tempfile.mkdtemp())
shutil.copy(a2.SCREEN, TMP / "test_screen.csv")
a2.SCREEN = TMP / "test_screen.csv"   # pick_test reads and writes this copy, not the real one

model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
tests = a2.test_questions()


def run(team_kept, translate, new_test_drop):
    rows = a2.gather()
    for i, r in enumerate(rows):
        r["id"] = f"a2-{i:05d}"
        src = r["source"] if team_kept else ("public" if r["source"] == "team" else r["source"])   # the first build dropped Taglish
        r["dropped"] = a2.drop_reason(r["text"], src)
        r["kind"] = None if r["dropped"] else a2.kind_of(r["text"])
    seen = set()
    for r in rows:
        if r["dropped"]: continue
        k = a2.norm(r["text"])
        if k in seen: r["dropped"] = "duplicate"
        seen.add(k)
    prep = a2.english if translate else (lambda t: t)
    embed = lambda texts: model.encode(prep(texts), batch_size=128, normalize_embeddings=True, show_progress_bar=False)
    qs = [r for r in rows if not r["dropped"] and r["kind"] == "question"]
    emb = embed([r["text"] for r in qs])
    sims = emb @ embed(tests).T
    for r, row in zip(qs, sims):
        if row.max() >= a2.NEAR_TEST: r["dropped"] = "close to a test question"
    kept = []
    for i, r in enumerate(qs):
        if r["dropped"]: continue
        if kept and (emb[kept] @ emb[i]).max() >= a2.NEAR_DUPLICATE:
            r["dropped"] = "duplicate"
            continue
        kept.append(i)
    if new_test_drop:
        a2.pick_test(rows)
        test = [r for r in rows if r.get("test_real")]
        temb = embed([r["text"] for r in test])
        for r, e in zip(qs, emb):
            if r["dropped"] or r.get("test_real"): continue
            if (temb @ e).max() >= a2.NEAR_TEST: r["dropped"] = "close to the new test"
    status = {r["id"]: (r["dropped"] or r["kind"]) for r in rows}
    n = sum(1 for r in rows if not r["dropped"] and r["kind"] == "question" and r["source"] in ("brb", "lotte")) - 100
    return n, status, {r["id"]: r for r in rows}


steps = [("first build: team's Taglish dropped, compared without translation", False, False, False),
         ("+ team's Taglish kept", True, False, False),
         ("+ compared after withEnglish", True, True, False),
         ("+ near-copies of the final 100 dropped", True, True, True)]
out, prev = [], None
for name, a, b, c in steps:
    n, status, rows = run(a, b, c)
    changed = []
    if prev:
        for i, s in status.items():
            if s != prev[i] and rows[i]["source"] in ("brb", "lotte"):
                changed.append({"id": i, "text": rows[i]["text"], "before": prev[i], "after": s})
    out.append({"step": name, "realQuestions": n, "changedRealRows": changed})
    print(f"{n:5d}  {name}  ({len(changed)} real rows changed)")
    prev = status
(a2.OUT / "count_path.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
print("-> data/a2/count_path.json")
