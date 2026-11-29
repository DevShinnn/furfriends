"""Applies the A3 text edits that a teammate approved (ai-server/data/passages/text_edits.csv) to the library's source.

    python ai-server/apply_text_edits.py      # then: node scripts/build-knowledge.mjs

Each row holds a whole passage before and after (checked_by and checked_on filled in). The passage's answer is replaced
where it lives: its row in data/open/*.csv or data/qa.csv (the source) and its row in data/train.jsonl or data/test.jsonl
(what build-knowledge.mjs reads). Copies of a passage in the library (id-1, id-2 ...) come from the same row, so they
change with it. The script stops, changing nothing, unless every "before" is found exactly once in a source CSV and
exactly once in train/test, or the passage already reads "after" (so running it twice is safe).
Only rows with checked_by filled in are applied: nothing enters the library unless a teammate has checked it.
"""
import csv
import glob
import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent / "data"
LOG = DATA / "passages" / "text_edits.csv"


def lf(b):
    return b.replace(b"\r\n", b"\n").decode("utf8")


def main():
    edits = [r for r in csv.DictReader(LOG.open(encoding="utf-8-sig")) if r["checked_by"].strip()]
    sources = {p: lf(Path(p).read_bytes()) for p in [str(DATA / "qa.csv")] + sorted(glob.glob(str(DATA / "open" / "*.csv")))}
    jsonl = {p: lf(Path(p).read_bytes()) for p in [str(DATA / "train.jsonl"), str(DATA / "test.jsonl")]}
    plan = []
    for e in edits:
        before, after = e["before"].replace("\r\n", "\n"), e["after"].replace("\r\n", "\n")
        for group, esc in ((sources, lambda t: t.replace('"', '""')), (jsonl, lambda t: json.dumps(t, ensure_ascii=False)[1:-1])):
            b, a = esc(before), esc(after)
            found = [(p, t.count(b)) for p, t in group.items() if b in t]
            done = [p for p, t in group.items() if a in t]
            if len(found) == 1 and found[0][1] == 1:
                plan.append((group, found[0][0], b, a))
            elif not found and done:
                print(f"{e['passage_ids']}: already applied in {Path(done[0]).name}")
            else:
                sys.exit(f"{e['passage_ids']}: 'before' found {found} (needs exactly one place); nothing changed")
    for group, path, b, a in plan:
        group[path] = group[path].replace(b, a, 1)
    for group in (sources, jsonl):
        for path, text in group.items():
            if text != lf(Path(path).read_bytes()):
                Path(path).write_bytes(text.encode("utf8"))
                print("changed", Path(path).relative_to(DATA.parent))
    print(f"{len(edits)} checked edits; {len(plan)} replacements made")


if __name__ == "__main__":
    main()
