"""Writes ai-server/colab/a3_judge.ipynb: the 7B teacher reads each flagged library line (A3 source check) with the
closest page text and answers "supported", "partly" or "not supported", with a short reason.

    python ai-server/colab/make_a3_judge.py

The notebook reads a3_judge_input.jsonl (a copy of ai-server/results/a3/judge-input.jsonl) from the Drive folder
furfriends-a3 and writes a3_judge_output.csv there. The teacher's answers are AI output, not a review: the
sheet's review_decision and checked_by columns stay for people. Nothing in the library is changed.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent

CELL = r'''# A3 source check, the teacher's reading (about 30-45 minutes for ~650 lines on a T4)
# Run on a FRESH runtime with a T4 GPU, only this cell. It reads a3_judge_input.jsonl from the Drive folder
# furfriends-a3 and writes a3_judge_output.csv there (saved as it goes: if the runtime stops, run the cell again and
# it carries on). The teacher's answers are AI output, not a review. No passage is changed.
import os, json, re, csv, subprocess, sys, time
if 'model' in globals():
    raise SystemExit('A model is already loaded. Runtime -> Restart session first, then run only this cell.')
from google.colab import drive
drive.mount('/content/drive')
DIR = '/content/drive/MyDrive/furfriends-a3'
IN, OUT = f'{DIR}/a3_judge_input.jsonl', f'{DIR}/a3_judge_output.csv'
if not os.path.exists(IN): raise SystemExit(f'Put a3_judge_input.jsonl in My Drive/furfriends-a3 first ({IN} not found)')
gpu = subprocess.run(['nvidia-smi', '--query-gpu=name', '--format=csv,noheader'], capture_output=True, text=True).stdout.strip()
if not gpu: raise SystemExit('NO GPU: Runtime -> Change runtime type -> T4 GPU, then run this cell again')
print('GPU:', gpu)
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'bitsandbytes', 'accelerate'], check=True)
import torch
from transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig
MODEL, REVISION = 'Qwen/Qwen2.5-7B-Instruct', 'a09a35458c702b33eeacc393d103063234e8bc28'   # the same teacher as the v8 labels (teacher_version.json)

SYSTEM = ("You check a pet health app's library against its sources. You get one line from the library and the parts of "
          "the credited web page that are closest to it. Decide whether the page text supports the line.\n"
          "- supported: the page text says the same thing; different wording is fine.\n"
          "- partly: the page text supports some of the line, but the line adds or changes something (a number, a time, "
          "an instruction, an animal, a condition).\n"
          "- not supported: the page text doesn't say it, or says something different.\n"
          "Judge only from the page text given, not from what you know. Reply on one line: the verdict, then ' - ', "
          "then a reason of at most 15 words. Example: partly - the page gives 2 weeks, not 3.")

def user_text(r):
    parts = '\n'.join(f'[{i}] {t}' for i, t in enumerate(r['page_text'], 1))
    return (f"Library line: {r['line']}\n\nCredited source: {r['source']}\nPage text (closest parts):\n{parts}\n\n"
            "Is the library line supported, partly supported or not supported by this page text?")

def verdict(reply):
    t = reply.strip().lower()
    for v in ('not supported', 'partly', 'supported'):
        if t.startswith(v): return v
    return 'unclear'

rows = [json.loads(l) for l in open(IN, encoding='utf8') if l.strip()]
done = {}
if os.path.exists(OUT):
    with open(OUT, encoding='utf-8-sig') as f:
        done = {r['row']: r for r in csv.DictReader(f)}
todo = [r for r in rows if r['row'] not in done]
print(f'{len(rows)} lines; {len(done)} already done; {len(todo)} to read')

tok = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
tok.padding_side = 'left'
model = AutoModelForCausalLM.from_pretrained(MODEL, revision=REVISION, device_map='auto',
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.float16))

FIELDS = ['row', 'risk', 'passage_ids', 'line', 'teacher_verdict', 'teacher_reason', 'teacher_raw']
new_file = not os.path.exists(OUT)
f = open(OUT, 'a', newline='', encoding='utf-8-sig')
w = csv.DictWriter(f, fieldnames=FIELDS)
if new_file: w.writeheader()
start, SIZE = time.time(), 4
for i in range(0, len(todo), SIZE):
    batch = todo[i:i + SIZE]
    texts = [tok.apply_chat_template([{'role': 'system', 'content': SYSTEM}, {'role': 'user', 'content': user_text(r)}],
                                     tokenize=False, add_generation_prompt=True) for r in batch]
    enc = tok(texts, return_tensors='pt', padding=True).to(model.device)
    with torch.no_grad():
        gen = model.generate(**enc, max_new_tokens=48, do_sample=False)
    for r, g in zip(batch, gen):
        raw = tok.decode(g[enc['input_ids'].shape[1]:], skip_special_tokens=True).strip().split('\n')[0]
        reason = raw.split(' - ', 1)[1].strip() if ' - ' in raw else ''
        out = {'row': r['row'], 'risk': r['risk'], 'passage_ids': r['passage_ids'], 'line': r['line'],
               'teacher_verdict': verdict(raw), 'teacher_reason': reason, 'teacher_raw': raw}
        w.writerow(out); done[r['row']] = out
    f.flush()
    if (i // SIZE) % 10 == 0:
        print(f'{len(done)}/{len(rows)}  {time.time() - start:.0f}s  last: {out["teacher_verdict"]} | {out["line"][:60]}')
f.close()

from collections import Counter
print('\nTeacher verdicts (AI output, not a review):')
for risk in ('1 number not on the page', '2 safety line', '3 other', 'all'):
    c = Counter(d['teacher_verdict'] for d in done.values() if risk == 'all' or d['risk'] == risk)
    print(f'  {risk}: ' + ', '.join(f'{k} {v}' for k, v in sorted(c.items())))
print(f'\nSaved: {OUT}. Download it, or tell Claude it is in Drive (furfriends-a3).')
'''

nb = {
    "nbformat": 4, "nbformat_minor": 0,
    "metadata": {"accelerator": "GPU", "colab": {"gpuType": "T4", "provenance": []},
                 "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}},
    "cells": [
        {"cell_type": "markdown", "metadata": {}, "source": [
            "**A3 source check: the teacher's reading.** Before running: put `a3_judge_input.jsonl` in a Drive folder "
            "named `furfriends-a3` (My Drive/furfriends-a3). Then Runtime → Change runtime type → T4 GPU, and run the "
            "one cell below on a fresh runtime. It writes `a3_judge_output.csv` to the same folder. The verdicts are "
            "AI output, not a review; no passage is changed."]},
        {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": CELL.strip("\n").splitlines(True)},
    ],
}
(HERE / "a3_judge.ipynb").write_text(json.dumps(nb, indent=1, ensure_ascii=False), "utf8")
print("wrote", HERE / "a3_judge.ipynb")
