"""Writes colab/teacher_check_1234.ipynb (2026-11-28, v8 plan Decisions 22): what the teacher picks on the 63 test
prompts where v8-draft-2 replied "1,2,3,4". A diagnostic only: the teacher's picks on test prompts are never used for
training or tuning.

The same teacher and the same v4 prompt as the relabel (make_v4_notebooks.py: system, the three approved examples, "pick
1 to 4 groups"). The prompts are written into the notebook, so nothing has to be uploaded to Drive. It prints, and saves
in Drive as teacher_1234.txt, per prompt the teacher's picks, and counts: exactly 1,2,3,4 / all within 1-4 / some
outside 1-4 / refused / broke the rule.

Run: python ai-server/colab/make_teacher_check_1234.py   (after npx vite-node scripts/v8draft2-position.mjs)"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from make_v4_notebooks import TEACHER, lit, notebook  # noqa: E402

ROOT = os.path.join(HERE, "..")
pos = json.load(open(os.path.join(ROOT, "results", "v8draft2", "position-1234.json"), encoding="utf-8"))
prompts = {r["id"]: r for r in map(json.loads, open(os.path.join(ROOT, "data", "v8draft2", "test_prompts.jsonl"), encoding="utf-8"))}
groups = {m["id"]: m for m in map(json.loads, open(os.path.join(ROOT, "data", "v8draft2", "test_groups.jsonl"), encoding="utf-8"))}
rows = [{"id": r["id"], "kind": prompts[r["id"]]["kind"], "messages": prompts[r["id"]]["messages"], "n_groups": len(groups[r["id"]]["groups"]),
         "top_passage_groups": r["topPassageGroups"], "minilm_top4": r["minilmTop4"]} for r in pos["rows"]]
assert len(rows) == pos["summary"]["prompts"]

CELL = r"""# Teacher check "1,2,3,4": the teacher's picks on the 63 test prompts where v8-draft-2 replied 1,2,3,4 (5-10 minutes)
# A diagnostic only: these picks are never used for training. Run on a FRESH runtime with a T4 GPU, only this cell.
# It writes teacher_1234.txt in Drive. Nothing else is changed.
""" + TEACHER + r"""ROWS = %(rows)s
print(f'Asking the teacher on {len(ROWS)} prompts ...', flush=True)
replies = teach(ROWS)
count = {'exactly 1,2,3,4': 0, 'all within 1-4 (not exactly 1,2,3,4)': 0, 'some outside 1-4': 0, 'refused (0)': 0, 'broke the rule': 0}
lines = []
for r, rep in zip(ROWS, replies):
    nums = v4_numbers(rep, r['n_groups'])
    if nums is None: k = 'broke the rule'
    elif nums == [0]: k = 'refused (0)'
    elif nums == [1, 2, 3, 4]: k = 'exactly 1,2,3,4'
    elif max(nums) <= 4: k = 'all within 1-4 (not exactly 1,2,3,4)'
    else: k = 'some outside 1-4'
    count[k] += 1
    lines.append(f"{r['id']} | {r['kind']} | {r['n_groups']} groups, top passage {r['top_passage_groups']} | MiniLM top 4 {r['minilm_top4']} | teacher {rep!r} -> {nums} | {k}")
text = '\n'.join(lines) + '\n\nCounts: ' + json.dumps(count)
open(f'{DIR}/teacher_1234.txt', 'w', encoding='utf-8').write(text)
print(text)
print('\nCopy everything above and send it to Claude (also saved in Drive as teacher_1234.txt).')
""" % {"rows": lit(rows)}

json.dump(notebook([("markdown", "**Teacher check \"1,2,3,4\" (one cell, a diagnostic only):** on a fresh T4 GPU runtime, run the one cell below and send Claude everything it prints."),
                    ("code", CELL)]), open(os.path.join(HERE, "teacher_check_1234.ipynb"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("Wrote teacher_check_1234.ipynb with", len(rows), "prompts")
