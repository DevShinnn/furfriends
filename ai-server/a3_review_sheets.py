"""A3: review sheets from the Colab teacher's reading (a3_judge.ipynb -> results/a3/a3_judge_output.csv).

    python ai-server/a3_review_sheets.py

- docs/a3/review-risk-1-2.csv: every risk 1 (number not on the page) and risk 2 (safety line) line the teacher marked
  "partly" or "not supported".
- docs/a3/calibration-risk-3.csv: 20 risk-3 lines the teacher marked "not supported", drawn at random (seed 20261129),
  so people can see how often the teacher is right.
Each row: the page text the teacher saw, its verdict and reason, and empty decision / checked_by / note columns
(decision: keep / fix credit / reword to match source / remove). The teacher's verdicts are AI output, not a review.
No passage is changed.
"""
import csv
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
A3 = ROOT / "ai-server" / "results" / "a3"
OUT = ROOT / "docs" / "a3"
SEED, SAMPLE = 20261129, 20

judged = list(csv.DictReader((A3 / "a3_judge_output.csv").open(encoding="utf-8-sig")))
inputs = {j["row"]: j for j in map(json.loads, (A3 / "judge-input.jsonl").read_text("utf8").splitlines()) if j}
for r in judged:
    j = inputs[r["row"]]
    assert j["line"] == r["line"], r["row"]   # the output belongs to this input

FIELDS = ["row", "risk", "passage_ids", "line", "credited_source", "credited_page", "page_text_seen",
          "teacher_verdict", "teacher_reason", "decision", "checked_by", "note"]


def write(name, rows):
    with (OUT / name).open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(FIELDS)
        for r in rows:
            j = inputs[r["row"]]
            seen = "\n".join(f"[{i}] {t}" for i, t in enumerate(j["page_text"], 1))
            w.writerow([r["row"], r["risk"], r["passage_ids"], r["line"], j["source"], j["page"], seen,
                        r["teacher_verdict"], (r["teacher_reason"] or r["teacher_raw"]).lstrip("- ").strip(), "", "", ""])
    return len(rows)


doubt = ("partly", "not supported")
review = [r for r in judged if r["risk"][0] in "12" and r["teacher_verdict"] in doubt]
pool = [r for r in judged if r["risk"][0] == "3" and r["teacher_verdict"] == "not supported"]
sample = sorted(random.Random(SEED).sample(pool, SAMPLE), key=lambda r: r["row"])
print("review-risk-1-2.csv:", write("review-risk-1-2.csv", review), "rows")
print(f"calibration-risk-3.csv: {write('calibration-risk-3.csv', sample)} rows (of {len(pool)} risk-3 'not supported', seed {SEED})")
