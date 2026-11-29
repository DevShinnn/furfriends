"""A3: merges a reviewer's decisions (row,decision,note) into a review sheet, with their checked_by code.

    python ai-server/a3_merge_decisions.py docs/a3/review-risk-1-2.csv ai-server/results/a3/review/decisions-risk-1-2-T1.csv "T1 (AI-assisted)"

Every sheet row must have exactly one decision and every decision a sheet row; otherwise nothing is written.
No passage is changed.
"""
import csv
import sys

sheet, decisions, who = sys.argv[1], sys.argv[2], sys.argv[3]
ALLOWED = {"keep", "keep (safety credit)", "fix credit", "reword to match source", "remove"}
rows = list(csv.DictReader(open(sheet, encoding="utf-8-sig")))
fields = list(rows[0].keys())
dec = {}
for d in csv.DictReader(open(decisions, encoding="utf-8-sig")):
    assert d["row"] not in dec, f"two decisions for {d['row']}"
    assert d["decision"] in ALLOWED, f"{d['row']}: unknown decision {d['decision']!r}"
    dec[d["row"]] = d
missing, extra = {r["row"] for r in rows} - set(dec), set(dec) - {r["row"] for r in rows}
assert not missing and not extra, f"rows without a decision: {sorted(missing)}; decisions without a row: {sorted(extra)}"
for r in rows:
    r["decision"], r["note"], r["checked_by"] = dec[r["row"]]["decision"], dec[r["row"]]["note"] or "", who
with open(sheet, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=fields)
    w.writeheader()
    w.writerows(rows)
print(f"merged {len(rows)} decisions into {sheet} (checked_by {who})")
