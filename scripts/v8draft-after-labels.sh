#!/usr/bin/env bash
# v8-draft sprint: run once labels.jsonl is in ai-server/data/v8draft/ (from the PET folder: bash scripts/v8draft-after-labels.sh)
# 1. the 01:30 check -> drop_ids.txt (for Drive, before cell 6)   2. tune the baseline once, locked
# 3. the baseline's test run, once                                 4. the evaluation (v6, baseline; v8-draft when there)
set -e
L=ai-server/data/v8draft/labels.jsonl
test -s "$L" || { echo "No $L yet"; exit 1; }
echo "== labels: $(wc -l < "$L")"
npx vite-node scripts/v8draft-filter.mjs "$L"
echo "== drop_ids.txt: $(wc -l < ai-server/data/v8draft/drop_ids.txt) ids"
npx vite-node scripts/v8draft-replies.mjs tune "$L"
npx vite-node scripts/v8draft-replies.mjs baseline
npx vite-node scripts/v8draft-eval.mjs
