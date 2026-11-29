"""A3: T1's decisions on docs/a3/text-edits-for-check.csv (2026-11-29, checked_by "T1 (AI-assisted)"), merged into the
sheet with the final wording, and the approved edits as whole passages, before and after (each passage once, with every
edit on it applied in order: q8f7ea5 gets t07 and t08; qa6acf7 gets t10's removal and "From that stage:").

    python ai-server/a3_approved_edits.py   → docs/a3/text-edits-for-check.csv (decisions merged)
                                              docs/a3/approved-text-edits.csv (one row per passage, for the library)

Nothing in the library is changed here; the library edit is a separate branch.
"""
import csv
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WHO = "T1 (AI-assisted)"
SHEET = ROOT / "docs/a3/text-edits-for-check.csv"
DECISIONS = {  # edit → (decision, note, final after line or None to keep the drafted one, extra (before, after) changes)
    "t01": ("approve", "", None, []),
    "t02": ("approve", "", None, []),
    "t03": ("approve", "", None, []),
    "t04": ("approve with change", "make the line just 'Vaccines: kitten shots start at 2 to 3 months old.' (the rest "
            "repeats the Vet visits bullet); other kitten passages say 6 to 8 weeks (Cornell), so add the conflict to the "
            "limitations", "Vaccines: kitten shots start at 2 to 3 months old.", []),
    "t05": ("approve with change", "use 'Common signs include:' (bleeding signs aren't early-stage)", "Common signs include:", []),
    "t06": ("approve", "", None, []),
    "t07": ("approve with change", "'Sudden trouble breathing, pale gums, collapse, or dark, bloody or coffee-colored urine "
            "is an emergency.'", "Sudden trouble breathing, pale gums, collapse, or dark, bloody or coffee-colored urine is an emergency.", []),
    "t08": ("approve", "same passage as t07; apply both", None, []),
    "t09": ("approve", "", None, []),
    "t10": ("approve with change", "change 'From that age:' to 'From that stage:'", None, [("From that age:", "From that stage:")]),
}

rows = list(csv.DictReader(SHEET.open(encoding="utf-8-sig")))
assert sorted(r["edit"] for r in rows) == sorted(DECISIONS), "every edit needs exactly one decision"
lib = {e["id"]: e for e in json.loads(subprocess.run(["node", str(ROOT / "scripts/library-dump.mjs")], capture_output=True,
                                                     check=True, cwd=ROOT).stdout.decode("utf8"))}

passages = {}   # first passage id → [ids, text now, text after]
for r in rows:
    decision, note, final, extra = DECISIONS[r["edit"]]
    if final is not None:
        r["after_line"] = final
    r.update(decision=decision, checked_by=WHO, note=note)
    ids = [i.strip() for i in r["passage_ids"].split(";")]
    entry = passages.setdefault(ids[0], [ids, lib[ids[0]]["a"], lib[ids[0]]["a"]])
    text = entry[2]
    if r["kind"] == "remove":
        line = r["before_line"]
        assert line in text, (r["edit"], line)
        text = text.replace(" " + line, "", 1) if (" " + line) in text else text.replace(line + "\n", "", 1)
    else:
        assert r["before_line"] in text, (r["edit"], r["before_line"])
        text = text.replace(r["before_line"], r["after_line"], 1)
    for a, b in extra:
        assert text.count(a) == 1, (r["edit"], a)
        text = text.replace(a, b)
    entry[2] = text
for r in rows:   # the passage after every approved edit on it
    r["passage_after"] = passages[r["passage_ids"].split(";")[0].strip()][2]

with SHEET.open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
with (ROOT / "docs/a3/approved-text-edits.csv").open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f)
    w.writerow(["passage_ids", "edits", "before", "after", "checked_by", "checked_on"])
    for first, (ids, before, after) in passages.items():
        edits = "; ".join(r["edit"] for r in rows if r["passage_ids"].split(";")[0].strip() == first)
        w.writerow(["; ".join(ids), edits, before, after, WHO, "2026-11-29"])
print(f"{len(rows)} decisions merged; {len(passages)} passages edited")
