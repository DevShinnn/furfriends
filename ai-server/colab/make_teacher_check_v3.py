"""Writes colab/teacher_check_v3.ipynb (2026-11-28, v8 plan Decisions 20): one cell that tries two prompts against the
teacher's over-caution on the 40-case development set, beside the first teacher (OLD) and prompt v2 (V2).
Run: python ai-server/colab/make_teacher_check_v3.py"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data", "v8draft")
rows = {r["id"]: r for r in map(json.loads, open(os.path.join(DATA, "colab", "train_prompts.jsonl"), encoding="utf-8"))}
dev = [json.loads(l) for l in open(os.path.join(DATA, "teacher_dev40.jsonl"), encoding="utf-8")]
drop = set(open(os.path.join(DATA, "drop_ids.txt"), encoding="utf-8").read().split())
teacher = json.load(open(os.path.join(DATA, "teacher_version.json"), encoding="utf-8"))
P3 = json.load(open(os.path.join(HERE, "teacher_prompt_v3.json"), encoding="utf-8"))
old_system = {r["messages"][0]["content"] for r in rows.values()}
assert len(old_system) == 1 and len(dev) == 40
dev_ids = {d["id"] for d in dev}
examples = []
for ex in P3["A_fewshot"]["examples"]:
    assert ex["id"] in rows and ex["id"] not in dev_ids and ex["id"] not in drop, ex["id"]   # training prompts only
    examples.append({"user": rows[ex["id"]]["messages"][1]["content"], "answer": ex["answer"]})
cases = [{"id": d["id"], "kind": d["kind"], "old": d["first_teacher_reply"], "v2": d["prompt_v2_reply"]} for d in dev]

CELL = r"""# Teacher check v3: two prompts against the teacher's over-caution, on the 40-case development set (25-40 minutes)
# Run on a FRESH runtime with a T4 GPU (Runtime -> Change runtime type -> T4 GPU). Run only this cell.
# It connects Drive, installs what it needs and loads the same teacher with transformers in 4-bit (never vLLM). It reads
# train_prompts.jsonl in Drive and writes teacher_v3_40.txt there. No labels are changed.
#   A  few-shot: the first teacher's prompt plus 3 worked examples (full answer, partial answer, "0" for a different problem)
#   B  per group: "Does this group help answer any part of the question?" yes/no for each group; picked = the "yes" ones
import os, json, re, subprocess, sys
if 'model' in globals() or 'llm' in globals():
    raise SystemExit('A teacher is already loaded. Runtime -> Restart session first, then run only this cell.')
from google.colab import drive
drive.mount('/content/drive')
DIR = '/content/drive/MyDrive/furfriends-v8draft'
gpu = subprocess.run(['nvidia-smi', '--query-gpu=name', '--format=csv,noheader'], capture_output=True, text=True).stdout.strip()
if not gpu: raise SystemExit('NO GPU: Runtime -> Change runtime type -> T4 GPU, then run this cell again')
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'bitsandbytes', 'accelerate'], check=True)
import torch
from transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig
MODEL, REVISION = %(model)r, %(revision)r     # the same teacher as the first labels (teacher_version.json)
OLD_SYSTEM = %(old_system)r
EXAMPLES = %(examples)s
B_SYSTEM, B_ASK = %(b_system)r, %(b_ask)r
CASES = %(cases)s
MAX_NEW = 24
tok = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
tok.padding_side = 'left'
model = AutoModelForCausalLM.from_pretrained(MODEL, revision=REVISION, device_map='auto',
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.float16))
rows = {r['id']: r for r in map(json.loads, open(f'{DIR}/train_prompts.jsonl', encoding='utf-8'))}

def generate(conversations, size):
    out = []
    for i in range(0, len(conversations), size):
        texts = [tok.apply_chat_template(m, tokenize=False, add_generation_prompt=True) for m in conversations[i:i + size]]
        enc = tok(texts, return_tensors='pt', padding=True).to(model.device)
        with torch.no_grad():
            gen = model.generate(**enc, max_new_tokens=MAX_NEW, do_sample=False)
        out += [tok.decode(g[enc['input_ids'].shape[1]:], skip_special_tokens=True).strip() for g in gen]
        print(f'  {min(i + size, len(conversations))}/{len(conversations)}', flush=True)
    return out

def numbers(reply, n_groups):
    nums = [int(x) for x in re.findall(r'\d+', reply)]
    if nums == [0]: return [0]
    if not nums or any(x < 1 or x > n_groups for x in nums): return None
    return sorted(set(nums))

def groups_of(user_text):
    # The numbered groups of a prompt: [(n, passage title, text)], read from the prompt as sent.
    head, body = user_text.split('\n\nNumbered groups from the checked library:\n', 1)
    body = body.rsplit('\n\nWhich numbers', 1)[0]
    out, title = [], ''
    for line in body.split('\n'):
        m = re.match(r'^From "(.*)":$', line)
        if m: title = m.group(1); continue
        m = re.match(r'^\[(\d+)\] (.*)$', line)
        if m: out.append([int(m.group(1)), title, m.group(2)]); continue
        if line.strip() and out: out[-1][2] += '\n' + line
    return head, out

# A: few-shot
shots = [{'role': 'system', 'content': OLD_SYSTEM}]
for ex in EXAMPLES:
    shots += [{'role': 'user', 'content': ex['user']}, {'role': 'assistant', 'content': ex['answer']}]
print('A: few-shot')
a_replies = generate([shots + [rows[c['id']]['messages'][1]] for c in CASES], 4)

# B: one yes/no question per group
print('B: per group')
asks, owner = [], []
for c in CASES:
    head, groups = groups_of(rows[c['id']]['messages'][1]['content'])
    assert len(groups) == rows[c['id']]['n_groups'], c['id']
    for n, title, text in groups:
        asks.append([{'role': 'system', 'content': B_SYSTEM},
                     {'role': 'user', 'content': f'{head}\n\nGroup from "{title}":\n{text}\n\n{B_ASK}'}])
        owner.append((c['id'], n))
b_raw = generate(asks, 16)
b_yes, b_bad = {}, {}
for (cid, n), rep in zip(owner, b_raw):
    word = rep.strip().lower()
    if word.startswith('yes'): b_yes.setdefault(cid, []).append(n)
    elif not word.startswith('no'): b_bad.setdefault(cid, []).append(f'{n}:{rep!r}')

lines, count = [], {}
for c, a in zip(CASES, a_replies):
    r = rows[c['id']]
    ng = r['n_groups']
    b = ','.join(map(str, sorted(b_yes.get(c['id'], [])))) or '0'
    k = count.setdefault(c['kind'], {'cases': 0, 'OLD 0': 0, 'V2 0': 0, 'A 0': 0, 'B 0': 0, 'A unusable': 0, 'B unclear answers': 0})
    k['cases'] += 1
    k['OLD 0'] += numbers(c['old'], ng) == [0]; k['V2 0'] += numbers(c['v2'], ng) == [0]
    k['A 0'] += numbers(a, ng) == [0]; k['A unusable'] += numbers(a, ng) is None
    k['B 0'] += b == '0'; k['B unclear answers'] += len(b_bad.get(c['id'], []))
    bad = f" (unclear: {', '.join(b_bad[c['id']])})" if c['id'] in b_bad else ''
    lines.append(f"{c['id']} | {r['species'] or 'no pet'} | {c['kind']} | groups {ng} | OLD {c['old']!r} | V2 {c['v2']!r} | "
                 f"A {a!r} -> {numbers(a, ng)} | B {b}{bad} | {r['question'][:80]}")
text = '\n'.join(lines) + '\n\nHow often each prompt says "0", per kind: ' + json.dumps(count)
open(f'{DIR}/teacher_v3_40.txt', 'w', encoding='utf-8').write(text)
print(text)
print('\nCopy everything above and send it to Claude (also saved in Drive as teacher_v3_40.txt).')
""" % {"model": teacher["model"], "revision": teacher["revision"], "old_system": old_system.pop(),
       "examples": "[" + chr(10) + "".join(f" {e!r},{chr(10)}" for e in examples) + "]",
       "b_system": P3["B_per_group"]["system"], "b_ask": P3["B_per_group"]["ask"],
       "cases": "[" + chr(10) + "".join(f" {c!r},{chr(10)}" for c in cases) + "]"}

note = {"cell_type": "markdown", "metadata": {}, "source": ["**Teacher check v3 (one cell):** on a fresh T4 GPU runtime, run the one cell below and send Claude everything it prints."]}
code = {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": CELL.strip("\n").splitlines(keepends=True)}
nb = {"cells": [note, code], "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"},
      "kernelspec": {"name": "python3", "display_name": "Python 3"}, "language_info": {"name": "python"}},
      "nbformat": 4, "nbformat_minor": 0}
path = os.path.join(HERE, "teacher_check_v3.ipynb")
json.dump(nb, open(path, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("Wrote", path)
