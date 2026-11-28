"""v6's fixed template words (2026-11-28, the strict check for the live app, src/lib/strictCheck.js).

    python scripts/v6-template-words.py   → src/lib/v6TemplateWords.json

The strict check blocks a v6 answer that has a word of 3 or more letters found in neither the passages sent, the
owner's words and pet details, nor v6's own fixed phrases. Those phrases come from v6's training format:
  1. the literal phrases ai-server/build_rag_data.py wrote into v6's training answers (guide_answer: "This sounds like
     it could be ...", "What to do now:", "Don't:", "Go to the vet now if there's:", the two closing lines; the poison
     opener) and the "couldn't find" reply (src/lib/aiPrompt.json notFound);
  2. every word a training answer in ai-server/data/rag_train_v6.jsonl has that its own passages, the owner's messages
     and the pet's details don't: what v6 was trained to add on its own (the pet-notes lines, "this sounds", ...).
Words are lower-cased runs of letters, 3 or more long, split the same way as strictCheck.js does."""
import json
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
words = lambda t: {w for w in re.findall(r"[^\W\d_]+", t.lower()) if len(w) >= 3}

PHRASES = [
    "This sounds like it could be",
    "Go to the vet now if there's:",
    "What to do now:",
    "Don't:",
    "Go to your vet or the nearest 24-hour clinic now.",
    "Call your vet for advice, and go in if it gets worse.",
    "Yes, this can be dangerous. It's on FurFriends' list of common poisons:",
    json.load(open(os.path.join(ROOT, "src", "lib", "aiPrompt.json"), encoding="utf-8"))["notFound"],
]
fixed = set().union(*map(words, PHRASES))

added, examples = {}, 0
for line in open(os.path.join(ROOT, "ai-server", "data", "rag_train_v6.jsonl"), encoding="utf-8"):
    r = json.loads(line)
    examples += 1
    given = " ".join(s["label"] + " " + s["text"] for s in r["sources"]) + " " + " ".join(m["content"] for m in r["messages"][:-1]) \
        + " " + json.dumps(r.get("pet"), ensure_ascii=False)
    for w in words(r["messages"][-1]["content"]) - words(given):
        added[w] = added.get(w, 0) + 1

out = {"made": "scripts/v6-template-words.py", "trainingExamples": examples, "phrases": PHRASES, "fromPhrases": sorted(fixed),
       "fromTraining": dict(sorted(added.items(), key=lambda kv: (-kv[1], kv[0]))), "words": sorted(fixed | set(added))}
json.dump(out, open(os.path.join(ROOT, "src", "lib", "v6TemplateWords.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print(f"{len(out['words'])} words: {len(fixed)} from the fixed phrases, {len(added)} added by training answers ({examples} examples)")
