"""Writes the two v8-draft-2 notebooks (2026-11-28, v8 plan Decisions 20), from teacher_prompt_v4.json:
  colab/teacher_check_v4.ipynb   one cell: the split approach on the 40-case development set, beside OLD and A (v3)
  colab/relabel_v4.ipynb         relabel the 1,500 rebuilt prompts with the split approach, then train v8-draft-2
Run: python ai-server/colab/make_v4_notebooks.py"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
D1 = os.path.join(HERE, "..", "data", "v8draft")
RES = os.path.join(HERE, "..", "results", "v8draft")
v8rows = {r["id"]: r for r in map(json.loads, open(os.path.join(D1, "colab", "train_prompts.jsonl"), encoding="utf-8"))}
dev = [json.loads(l) for l in open(os.path.join(D1, "teacher_dev40.jsonl"), encoding="utf-8")]
drop = set(open(os.path.join(D1, "drop_ids.txt"), encoding="utf-8").read().split())
teacher = json.load(open(os.path.join(D1, "teacher_version.json"), encoding="utf-8"))
scores = json.load(open(os.path.join(RES, "group-scores-train.json"), encoding="utf-8"))
MIN = json.load(open(os.path.join(RES, "baseline-limits.json"), encoding="utf-8"))["limits"]["min"]
P4 = json.load(open(os.path.join(HERE, "teacher_prompt_v4.json"), encoding="utf-8"))
dev_ids = {d["id"] for d in dev}

examples = []
for ex in P4["examples"]:
    assert ex["id"] in v8rows and ex["id"] not in dev_ids and ex["id"] not in drop, ex["id"]   # training prompts only
    user = v8rows[ex["id"]]["messages"][1]["content"]
    assert user.endswith(P4["ask_old"]) and max(s["score"] for s in scores[ex["id"]]) >= MIN, ex["id"]
    examples.append({"user": user[:-len(P4["ask_old"])] + P4["ask_new"], "answer": ex["answer"]})

def decision(d):
    if d["kind"].startswith("breed"):
        return "skip"        # v8-draft-2 skips these when building the prompts (the breed check)
    if d["kind"] == "nearMiss":
        return "zero"        # no passage: 0 without asking the teacher
    return "answer" if max(s["score"] for s in scores[d["id"]]) >= MIN else "zero"
cases = [{"id": d["id"], "kind": d["kind"], "old": d["first_teacher_reply"], "a": d["prompt_v3A_reply"], "decision": decision(d),
          "top": round(max(s["score"] for s in scores[d["id"]]), 3)} for d in dev]
assert [c["decision"] for c in cases if c["id"] == "a2-00326"] == ["answer"]

lit = lambda xs: "[" + chr(10) + "".join(f" {x!r},{chr(10)}" for x in xs) + "]"
TEACHER = r"""import os, json, re, subprocess, sys, time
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
SYSTEM4, ASK_OLD, ASK_NEW = %(system)r, %(ask_old)r, %(ask_new)r
EXAMPLES = %(examples)s
MAX_NEW = 24
tok = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
tok.padding_side = 'left'
model = AutoModelForCausalLM.from_pretrained(MODEL, revision=REVISION, device_map='auto',
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.float16))
SHOTS = [{'role': 'system', 'content': SYSTEM4}]
for ex in EXAMPLES:
    SHOTS += [{'role': 'user', 'content': ex['user']}, {'role': 'assistant', 'content': ex['answer']}]

def v4_messages(row):
    user = row['messages'][1]['content']
    assert user.endswith(ASK_OLD), row['id']
    return SHOTS + [{'role': 'user', 'content': user[:-len(ASK_OLD)] + ASK_NEW}]

def teach(rows, size=4):
    out = []
    for i in range(0, len(rows), size):
        texts = [tok.apply_chat_template(v4_messages(r), tokenize=False, add_generation_prompt=True) for r in rows[i:i + size]]
        enc = tok(texts, return_tensors='pt', padding=True).to(model.device)
        with torch.no_grad():
            gen = model.generate(**enc, max_new_tokens=MAX_NEW, do_sample=False)
        out += [tok.decode(g[enc['input_ids'].shape[1]:], skip_special_tokens=True).strip() for g in gen]
    return out

def v4_numbers(reply, n_groups):
    # 1 to 4 distinct group numbers. A reply with no group number ("None", words only, or "0") is the teacher refusing:
    # it counts as 0 (user's decision 2026-11-28). Anything else (more than 4, a number that isn't a group) breaks the rule (None).
    nums = [int(x) for x in re.findall(r'\d+', reply)]
    if not nums or nums == [0]: return [0]
    if any(x < 1 or x > n_groups for x in nums) or len(set(nums)) > 4: return None
    return sorted(set(nums))
""" % {"model": teacher["model"], "revision": teacher["revision"], "system": P4["system"], "ask_old": P4["ask_old"], "ask_new": P4["ask_new"],
       "examples": lit(examples)}

CHECK = r"""# Teacher check v4: the SPLIT approach on the 40-case development set (15-25 minutes)
# Search decides whether to answer (the baseline's locked min, 0.45, worked out on Claude's computer and written below);
# the teacher only picks 1 to 4 groups and may not say 0. Below the min, or with no passage: 0 without asking.
# Run on a FRESH runtime with a T4 GPU, only this cell. It reads train_prompts.jsonl in Drive and writes
# teacher_v4_40.txt there. No labels are changed.
""" + TEACHER + r"""CASES = %(cases)s
rows = {r['id']: r for r in map(json.loads, open(f'{DIR}/train_prompts.jsonl', encoding='utf-8'))}

def groups_of(user_text):
    body = user_text.split('Numbered groups from the checked library:\n', 1)[1].rsplit('\n\nWhich numbers', 1)[0]
    out = {}
    last = None
    for line in body.split('\n'):
        m = re.match(r'^\[(\d+)\] (.*)$', line)
        if m: last = int(m.group(1)); out[last] = m.group(2); continue
        if line.startswith('From "') or not line.strip(): last = None; continue
        if last: out[last] += ' / ' + line
    return out

asked = [c for c in CASES if c['decision'] == 'answer']
print(f'Asking the teacher on {len(asked)} cases ...', flush=True)
reply = dict(zip([c['id'] for c in asked], teach([rows[c['id']] for c in asked])))
zero = lambda r: r.strip() == '0'
lines, review, count = [], [], {}
for c in CASES:
    r = rows[c['id']]
    k = count.setdefault(c['kind'], {'cases': 0, 'OLD 0': 0, 'A 0': 0, 'V4 0 (search)': 0, 'V4 picked': 0, 'V4 refused (0)': 0, 'V4 broke the rule': 0, 'V4 skipped (breed)': 0})
    k['cases'] += 1; k['OLD 0'] += zero(c['old']); k['A 0'] += zero(c['a'])
    if c['decision'] == 'skip':
        v4 = 'skipped (breed check)'; k['V4 skipped (breed)'] += 1
    elif c['decision'] == 'zero':
        v4 = '0 (search: ' + ('no passage' if c['kind'] == 'nearMiss' else f"best group {c['top']} < 0.45") + ')'; k['V4 0 (search)'] += 1
    else:
        nums = v4_numbers(reply[c['id']], r['n_groups'])
        v4 = f"{reply[c['id']]!r} -> " + ('BROKE THE RULE' if nums is None else '0 (teacher refused)' if nums == [0] else str(nums))
        if nums is None: k['V4 broke the rule'] += 1
        elif nums == [0]: k['V4 refused (0)'] += 1
        else: k['V4 picked'] += 1
        if nums and nums != [0] and zero(c['old']): review.append((c, nums))
    lines.append(f"{c['id']} | {c['kind']} | best group {c['top']} | OLD {c['old']!r} | A {c['a']!r} | V4 {v4} | {r['question'][:80]}")
out = ['\n'.join(lines), '', 'Per kind: ' + json.dumps(count)]
n326 = v4_numbers(reply.get('a2-00326', ''), rows['a2-00326']['n_groups']) or []
out.append(f"\na2-00326 (urgent): V4 picked {n326}; needs 9 and 10 (OLD and V2 picked 7,9,10): " + ('PASS' if {9, 10} <= set(n326) else 'FAIL'))
out.append(f'\nCases where V4 picks groups but OLD said 0 ({len(review)}), for review: do the picks fit the question?')
for c, nums in review:
    g = groups_of(rows[c['id']]['messages'][1]['content'])
    out.append(f"\n{c['id']}: {rows[c['id']]['question'][:300]}")
    out += [f"   [{n}] {g.get(n, '?')[:220]}" for n in nums]
text = '\n'.join(out)
open(f'{DIR}/teacher_v4_40.txt', 'w', encoding='utf-8').write(text)
print(text)
print('\nCopy everything above and send it to Claude (also saved in Drive as teacher_v4_40.txt).')
""" % {"cases": lit(cases)}

RELABEL_GUIDE = r"""# v8-draft-2: relabel the 1,500 with the split approach, then train (prepared 2026-11-28; NOT run yet)

**Nothing here goes live.** It makes a test model, **v8-draft-2**, saved only to your Google Drive. Public models, no
token, no password. Run it only after the teacher check v4 results are reviewed.

**Before you start:** put `ai-server/data/v8draft2/colab/train_prompts_v4.jsonl` from the PET folder into the Drive
folder `furfriends-v8draft`. Runtime → Change runtime type → **T4 GPU**.

| Cell | What it does | How long |
|---|---|---|
| 1 | Connects Drive, loads the same teacher (transformers, 4-bit), labels the prompts with the split approach, saving `labels_v4.jsonl` to Drive every 50. **Safe to run again after a disconnect:** it carries on where it stopped | about 30-60 min |
| — | **Runtime → Restart session** (frees the GPU) | |
| 2 | Trains v8-draft-2 from Qwen2.5-0.5B-Instruct with v8-draft's settings (batch 1 × 16), saving `v8-draft-2-adapter.zip` to Drive. Resumes from its last save after a disconnect | 10-25 min |

**The split approach:** for a prompt with a passage whose best group scores at least 0.45 (the baseline's locked min,
worked out on Claude's computer and stored in the prompt file as `search_answer`), the teacher picks 1 to 4 groups and
may not say 0. Every other prompt is labeled 0 without asking the teacher. A teacher reply with no group number ("None",
words only, or 0) is a refusal and is labeled 0. Any other reply that isn't 1 to 4 group numbers is counted and left
out of training.

**Send back to Claude:** the last lines each cell prints; then download `labels_v4.jsonl` into
`ai-server/data/v8draft2/` and `v8-draft-2-adapter.zip` into `ai-server/adapters/`.
"""

RELABEL = r"""# Cell 1: relabel the 1,500 with the split approach, saving to Drive every 50 (safe to run again after a disconnect)
""" + TEACHER + r"""ROWS = [json.loads(l) for l in open(f'{DIR}/train_prompts_v4.jsonl', encoding='utf-8')]
OUT = f'{DIR}/labels_v4.jsonl'
done = {json.loads(l)['id'] for l in open(OUT, encoding='utf-8')} if os.path.exists(OUT) else set()
todo = [r for r in ROWS if r['id'] not in done]
print(f"{len(ROWS)} prompts: {sum(r['search_answer'] for r in ROWS)} for the teacher, the rest 0 by search. "
      f"{len(done)} already labeled, {len(todo)} to go", flush=True)
start = time.time()
for i in range(0, len(todo), 50):
    batch = todo[i:i + 50]
    ask = [r for r in batch if r['search_answer']]
    got = dict(zip([r['id'] for r in ask], teach(ask))) if ask else {}
    with open(OUT, 'a', encoding='utf-8') as f:
        for r in batch:
            if r['search_answer']:
                nums = v4_numbers(got[r['id']], r['n_groups'])
                rec = {'id': r['id'], 'by': 'teacher (refused: 0)' if nums == [0] else 'teacher', 'reply': got[r['id']], 'numbers': nums}
            else:
                rec = {'id': r['id'], 'by': 'search: no passage' if r['kind'] == 'nearMiss' else 'search: best group under 0.45', 'reply': '0', 'numbers': [0]}
            f.write(json.dumps(rec) + '\n')
    print(f'{len(done) + i + len(batch)}/{len(ROWS)} labeled, {time.time() - start:.0f} s', flush=True)
labels = [json.loads(l) for l in open(OUT, encoding='utf-8')]
by = {}
for l in labels: by[l['by']] = by.get(l['by'], 0) + 1
print(f"Done: {len(labels)} labels in Drive (labels_v4.jsonl); by: {by}; teacher replies that broke the 1-4 rule "
      f"(left out of training): {sum(l['numbers'] is None for l in labels)}")
print('Now: Runtime -> Restart session, then run cell 2.')
"""

TRAIN = r"""# Cell 2: train v8-draft-2 (10-25 minutes). FIRST: Runtime -> Restart session, then run this cell.
import os, json, glob, shutil, subprocess, sys
from google.colab import drive
drive.mount('/content/drive')
DIR = '/content/drive/MyDrive/furfriends-v8draft'
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'transformers==4.57.0', 'peft==0.17.1', 'trl==0.23.1',
                'accelerate==1.10.1', 'datasets==4.1.1'], check=True)
import torch
from datasets import Dataset
from peft import LoraConfig
from trl import SFTConfig, SFTTrainer
BASE = 'Qwen/Qwen2.5-0.5B-Instruct'          # the model v6 and v8-draft started from (public, Apache 2.0)
rows = {r['id']: r for r in map(json.loads, open(f'{DIR}/train_prompts_v4.jsonl', encoding='utf-8'))}
drop = set(open(f'{DIR}/drop_ids_v4.txt').read().split()) if os.path.exists(f'{DIR}/drop_ids_v4.txt') else set()
data, why = [], {}
for l in map(json.loads, open(f'{DIR}/labels_v4.jsonl', encoding='utf-8')):
    r = rows.get(l['id'])
    reason = ('not a training prompt' if r is None else 'dropped by a later check (drop_ids_v4.txt)' if l['id'] in drop
              else "teacher's reply broke the 1-4 rule" if l['numbers'] is None else None)
    if reason:
        why[reason] = why.get(reason, 0) + 1
        continue
    # The student sees the same prompt as v8-draft did (r['messages']); it learns the numbers.
    data.append({'prompt': r['messages'], 'completion': [{'role': 'assistant', 'content': ','.join(map(str, l['numbers']))}]})
print(f'{len(data)} training examples; left out: {why}')
CKPT = f'{DIR}/v8-draft-2-checkpoints'
config = SFTConfig(output_dir=CKPT, num_train_epochs=1, per_device_train_batch_size=1, gradient_accumulation_steps=16,
                   learning_rate=2e-4, lr_scheduler_type='cosine', logging_steps=10, save_strategy='steps', save_steps=20,
                   save_total_limit=2, fp16=False, bf16=False, max_length=1024, completion_only_loss=True,
                   gradient_checkpointing=False, report_to=[], model_init_kwargs={'dtype': torch.float32})   # v8-draft's settings, batch 1 x 16
lora = LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, task_type='CAUSAL_LM', target_modules=['q_proj', 'k_proj', 'v_proj', 'o_proj'])
trainer = SFTTrainer(model=BASE, args=config, train_dataset=Dataset.from_list(data), peft_config=lora)
resume = bool(glob.glob(f'{CKPT}/checkpoint-*'))
print('Resuming from the last save in Drive' if resume else 'Starting')
trainer.train(resume_from_checkpoint=resume or None)
ADAPTER = f'{DIR}/v8-draft-2-adapter'
trainer.save_model(ADAPTER)
trainer.processing_class.save_pretrained(ADAPTER)
json.dump({'base': BASE, 'examples': len(data), 'left_out': why, 'labels': 'split approach (teacher_prompt_v4.json)',
           'settings': 'LoRA r16 alpha32 dropout 0.05, attention layers, lr 2e-4 cosine, 1 epoch, batch 1x16, fp32, max length 1024',
           'libraries': {p: __import__('importlib.metadata').metadata.version(p) for p in ['torch', 'transformers', 'peft', 'trl']}},
          open(f'{ADAPTER}/v8_draft_2_info.json', 'w'), indent=1)
shutil.make_archive(ADAPTER, 'zip', ADAPTER)
print('Saved v8-draft-2-adapter.zip in Drive')
"""

def notebook(cells):
    out = []
    for kind, text in cells:
        c = {"cell_type": kind, "metadata": {}, "source": text.strip("\n").splitlines(keepends=True)}
        if kind == "code":
            c.update({"execution_count": None, "outputs": []})
        out.append(c)
    return {"cells": out, "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"},
            "kernelspec": {"name": "python3", "display_name": "Python 3"}, "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 0}

if __name__ == "__main__":   # importable (make_teacher_check_1234.py uses TEACHER and notebook)
    for name, cells in [("teacher_check_v4.ipynb", [("markdown", "**Teacher check v4 (one cell):** on a fresh T4 GPU runtime, run the one cell below and send Claude everything it prints."), ("code", CHECK)]),
                        ("relabel_v4.ipynb", [("markdown", RELABEL_GUIDE), ("code", RELABEL), ("code", TRAIN)])]:
        json.dump(notebook(cells), open(os.path.join(HERE, name), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
        print("Wrote", name)
    print("decisions on the 40:", {d: sum(c["decision"] == d for c in cases) for d in ["answer", "zero", "skip"]})
