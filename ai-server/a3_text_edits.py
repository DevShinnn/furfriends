"""A3: the text edits only, for the user to check (scope decision 2026-11-29: thesis project, no vet; the per-line
credit and the safety credit are recommendations, not built). From docs/a3/passage-edits-draft.csv: every rewording
that fixes a wrong fact or number, and the 2 removals. Credit fixes and safety tags stay documented, not applied.

    python ai-server/a3_text_edits.py   → docs/a3/text-edits-for-check.csv

Each row shows the whole passage before and after, so the edit can be read in place. Nothing is applied to the
library. Rewordings left out on purpose (they only move text for a credit or safety tag, no fact changes):
s006 (the IRR's name), s095 and s112 (split for the credit), and the s125 safety tag.
"""
import csv
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WRONG = {   # review row → what is wrong in the line now
    "s003": "fact: RA 9482 bans electrocution as a way of putting dogs down (euthanasia), not electrocution in general",
    "s019": "numbers: the page gives 2 to 3 months to start and vet visits every 3 to 4 weeks until about 6 months; '6 to 8 weeks' and '16 to 20 weeks' aren't on it",
    "s020": "number: '1 to 3 weeks after a bite' isn't on the page",
    "s039": "number: the page gives 90 percent of cats over 12 (one study), not 'more than 60%'",
    "s100": "fact: the page says dark bloody or coffee-colored urine (and pale gums), not dark brown",
    "s102": "fact: the dose is based on weight, not age",
    "s125": "number: signs resolve within 12 to 48 hours, not 1 to 3 days",
    "s161": "fact: no source found says 'yearly' for cats (user's decision: 'regular')",
    "s012": "fact: AAHA defines senior as the last 25% of lifespan, not an age (7 to 8 years)",
    "s021": "source: the 10% treat rule is for adult dogs; no puppy source was found",
}

lib = {e["id"]: e for e in json.loads(subprocess.run(["node", str(ROOT / "scripts/library-dump.mjs")], capture_output=True,
                                                     check=True, cwd=ROOT).stdout.decode("utf8"))}
draft = list(csv.DictReader((ROOT / "docs/a3/passage-edits-draft.csv").open(encoding="utf-8-sig")))


def edit(text, before, after):
    """The passage with one line replaced (or removed when after is None): a whole list line, or one sentence."""
    lines = text.split("\n")
    for i, raw in enumerate(lines):
        bare = re.sub(r"^\s*(?:[-*•]|\d+[.)])\s+", "", raw).strip()
        if bare == before.strip():
            if after is None:
                return "\n".join(lines[:i] + lines[i + 1:])
            lines[i] = raw[: len(raw) - len(raw.lstrip())] + raw.strip()[: len(raw.strip()) - len(bare)] + after
            return "\n".join(lines)
    assert before in text, before
    if after is None:
        return re.sub(r"\s*" + re.escape(before), "", text, count=1) if not text.startswith(before) else text.replace(before + " ", "", 1)
    return text.replace(before, after, 1)


rows = []
for d in draft:
    row = d["review_row"]
    if row not in WRONG or d["kind"] not in ("reword", "reword + credit fix", "remove"):
        continue
    removed = d["kind"] == "remove"
    ids = [i.strip() for i in d["passage_ids"].split(";")]
    before_text = lib[ids[0]]["a"]
    after_text = edit(before_text, d["before_line"], None if removed else d["after_line"])
    for other in ids[1:]:
        assert lib[other]["a"] == before_text, f"{other} differs from {ids[0]}"   # the copies get the same edit
    quote = d["source_quote"]
    src = d["after_credit"] if d["kind"] == "reword + credit fix" else d["before_credit"]
    rows.append({"edit": f"t{len(rows) + 1:02d}", "review_row": row, "kind": "remove" if removed else "reword",
                 "passage_ids": d["passage_ids"], "whats_wrong": WRONG[row], "before_line": d["before_line"],
                 "after_line": "(line removed)" if removed else d["after_line"], "source": src, "source_quote": quote,
                 "passage_before": before_text, "passage_after": after_text, "status": "needs check",
                 "decision": "", "checked_by": "", "note": ""})

dest = ROOT / "docs/a3/text-edits-for-check.csv"
with dest.open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
print(len(rows), "text edits:", sum(r["kind"] == "reword" for r in rows), "rewordings,", sum(r["kind"] == "remove" for r in rows), "removals")
