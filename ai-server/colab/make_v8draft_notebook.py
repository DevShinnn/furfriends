"""Writes colab/v8_draft.ipynb, the v8-draft sprint notebook (2026-11-28): the teacher labels the prompts, then v8-draft
is trained. Run: python ai-server/colab/make_v8draft_notebook.py"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))

GUIDE = r"""# FurFriends v8-draft: label and train (free Colab T4 GPU)

**Nothing here goes live.** v6 stays on the website. This makes a test model called **v8-draft**, saved only to your
Google Drive. It uses public models that need no Hugging Face account, and it never asks for a password or key.

## Before you start (5 minutes)

1. In **Google Drive**, make a folder named exactly **`furfriends-v8draft`** in *My Drive* (not inside another folder).
2. Put these two files from the PET folder into it: `ai-server/data/v8draft/colab/train_prompts.jsonl` and
   `ai-server/data/v8draft/colab/test_prompts.jsonl`.
3. Open https://colab.research.google.com → **File → Upload notebook** → choose `ai-server/colab/v8_draft.ipynb`.
4. **Runtime → Change runtime type → T4 GPU → Save.**

## Run the cells in order (click a cell, then the ▶ button on its left)

| Cell | What it does | How long |
|---|---|---|
| 1 | Connects your Google Drive (click **Connect** and allow it) and checks the GPU | 1 min |
| 2 | Installs the teacher's engine (vLLM; if that fails, it switches to plain transformers by itself) | 3–6 min |
| 3 | Downloads and loads the teacher, Qwen2.5-7B-Instruct, and saves its exact version | 3–8 min |
| 4 | The teacher answers **20 test cases**. It prints 20 lines: **copy all 20 and send them to Claude** | 1 min |
| 4b | (Added 2026-11-28; run on its own, on a **fresh runtime**.) A **less strict** teacher prompt on 40 cases, old and new replies side by side: **copy everything it prints and send it to Claude** | 10–15 min |
| 5 | The teacher labels the other ~1,500, saving to Drive every 50 | 10–25 min (vLLM), up to ~60 min without |
| — | **Runtime → Restart session** (frees the GPU), then run **cell 1** again | 1 min |
| 6 | Trains v8-draft from Qwen2.5-0.5B-Instruct (v6's starting model) with v6's settings, saving to Drive | 10–25 min |
| 7 | (Optional) Runs v8-draft on the test questions here too | 2–4 min |

You can keep working on other things while a cell runs. A spinning ▶ means it's still running.

## What you should see

- Cell 1: `Tesla T4` and `Found both files`. If it says **NO GPU**, do step 4 above, then run cell 1 again.
- Cell 2: a last line saying `Teacher engine: vLLM ...` or `Teacher engine: transformers ...`. Either is fine.
- Cell 3: the teacher's version (a long code after `revision`), then loading bars.
- Cell 4: 20 lines like `a2-01234 | cat | answer | groups 6 | reply '2,3' -> [2, 3] | My cat ...`.
- Cell 5: `150/1500 labeled ...` growing to the end, then `Done`.
- Cell 6: lines with `loss` going down, then `Saved v8-draft-adapter.zip`.

## If something goes wrong

- **Red error text:** copy the last 20 lines of it and send them to Claude.
- **Cell 3 says "vLLM could not run on this GPU":** do what it says (Restart session, cell 1, cell 3). It then uses
  transformers, which is slower but works.
- **Cell 2 says "restart the runtime" / "restart session":** Runtime → Restart session, run cell 1, then go on with
  cell 3 (no need to repeat cell 2).
- **It disconnects** (a "Reconnect" button, or "runtime disconnected"): click Reconnect, check the runtime is still
  T4 GPU, then run cell 1, cell 2, cell 3, and **cell 5** again (skip cell 4). Cell 5 reads `labels.jsonl` in Drive
  and carries on from where it stopped; nothing already labeled is lost. If training (cell 6) was cut off: Restart
  session, run cell 1 and cell 6 again; it resumes from its last save in Drive.
- **"You have exhausted your GPU quota":** stop and tell Claude. The labels saved so far are kept.

## What to send back to Claude

1. The **20 lines** printed by cell 4 (they're also saved in Drive as `teacher_first20.txt`).
2. When cell 5 is done: download **`labels.jsonl`** and **`teacher_version.json`** from the Drive folder and put them in
   the PET folder at `ai-server/data/v8draft/` (or send them).
3. When cell 6 is done: download **`v8-draft-adapter.zip`** from the Drive folder into `ai-server/adapters/`. Claude
   unzips it and runs the tests on this computer.
4. Any error text, with the cell number.
"""

CELLS = []
def md(text): CELLS.append({"cell_type": "markdown", "metadata": {}, "source": text})
def code(text): CELLS.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": text})

md(GUIDE)
code(r"""# Cell 1: connect Google Drive and check the GPU (1 minute)
import os, json, re, time, subprocess, sys
from google.colab import drive
drive.mount('/content/drive')
DIR = '/content/drive/MyDrive/furfriends-v8draft'
missing = [f for f in ['train_prompts.jsonl', 'test_prompts.jsonl'] if not os.path.exists(f'{DIR}/{f}')]
print('Missing in Drive folder furfriends-v8draft: ' + ', '.join(missing) if missing else 'Found both files')
gpu = subprocess.run(['nvidia-smi', '--query-gpu=name,memory.total', '--format=csv,noheader'], capture_output=True, text=True).stdout.strip()
print(gpu or 'NO GPU: Runtime -> Change runtime type -> T4 GPU, then run this cell again')
""")
code(r"""# Cell 2: install the teacher's engine (3-6 minutes). vLLM if it installs cleanly, otherwise transformers.
r = subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'vllm'], capture_output=True, text=True)
use_vllm = r.returncode == 0
if use_vllm:
    t = subprocess.run([sys.executable, '-c', 'import vllm; print(vllm.__version__)'], capture_output=True, text=True)
    use_vllm = t.returncode == 0
    print('vLLM installed:', t.stdout.strip() if use_vllm else 'but it fails to import: ' + t.stderr[-600:])
else:
    print('vLLM did not install:', r.stderr[-600:])
if not use_vllm:
    subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'bitsandbytes', 'accelerate'], check=True)
open('/content/use_vllm.txt', 'w').write('1' if use_vllm else '0')
print('Teacher engine:', 'vLLM with Qwen/Qwen2.5-7B-Instruct-AWQ (4-bit)' if use_vllm else 'transformers with Qwen/Qwen2.5-7B-Instruct in 4-bit (bitsandbytes)')
""")
code(r"""# Cell 3: load the teacher and save its exact version (3-8 minutes)
import importlib.metadata as md
from huggingface_hub import HfApi
USE_VLLM = open('/content/use_vllm.txt').read().strip() == '1'
MODEL = 'Qwen/Qwen2.5-7B-Instruct-AWQ' if USE_VLLM else 'Qwen/Qwen2.5-7B-Instruct'   # public, Apache 2.0, no token needed
REVISION = HfApi().model_info(MODEL).sha
if USE_VLLM:
    try:
        from vllm import LLM, SamplingParams
        llm = LLM(model=MODEL, revision=REVISION, quantization='awq', dtype='half', max_model_len=4096,
                  gpu_memory_utilization=0.88, enforce_eager=True)
    except Exception as e:
        open('/content/use_vllm.txt', 'w').write('0')
        raise SystemExit(f'vLLM could not run on this GPU ({type(e).__name__}: {str(e)[:300]}). '
                         'Do this: Runtime -> Restart session, run cell 1, then run cell 3 again: it will use transformers instead.')
    PARAMS = SamplingParams(temperature=0, max_tokens=12)
    def teach(batch):
        outs = llm.chat([r['messages'] for r in batch], PARAMS, use_tqdm=False)
        return [o.outputs[0].text.strip() for o in outs]
else:
    subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'bitsandbytes', 'accelerate'], check=True)
    import torch
    from transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig
    tok = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
    tok.padding_side = 'left'
    model = AutoModelForCausalLM.from_pretrained(MODEL, revision=REVISION, device_map='auto',
        quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.float16))
    def teach(batch, size=8):
        out = []
        for i in range(0, len(batch), size):
            texts = [tok.apply_chat_template(r['messages'], tokenize=False, add_generation_prompt=True) for r in batch[i:i + size]]
            enc = tok(texts, return_tensors='pt', padding=True).to(model.device)
            with torch.no_grad():
                gen = model.generate(**enc, max_new_tokens=12, do_sample=False)
            out += [tok.decode(g[enc['input_ids'].shape[1]:], skip_special_tokens=True).strip() for g in gen]
        return out
libs = ['torch', 'transformers'] + (['vllm'] if USE_VLLM else ['bitsandbytes'])
version = {'model': MODEL, 'revision': REVISION, 'engine': 'vllm (awq)' if USE_VLLM else 'transformers + bitsandbytes nf4',
           'decoding': 'greedy, at most 12 new tokens', 'libraries': {p: md.version(p) for p in libs}, 'gpu': gpu}
json.dump(version, open(f'{DIR}/teacher_version.json', 'w'), indent=1)
print(json.dumps(version, indent=1))
print('Teacher ready')
""")
code(r"""# Cell 4: the teacher's first 20 replies. Copy the 20 printed lines and send them to Claude (1 minute)
ROWS = [json.loads(l) for l in open(f'{DIR}/train_prompts.jsonl')]
def numbers(reply, n_groups):
    nums = [int(x) for x in re.findall(r'\d+', reply)]
    if nums == [0]:
        return [0]
    if not nums or any(x < 1 or x > n_groups for x in nums):
        return None          # not usable: no numbers, or a number that isn't a group
    return sorted(set(nums))
first = [r for r in ROWS if r.get('first20')]
lines = []
for r, rep in zip(first, teach(first)):
    lines.append(f"{r['id']} | {r['species'] or 'no pet'} | {r['kind']}{' | passages have urgent lines (code adds them only if a group is picked)' if r['has_urgent'] else ''} | "
                 f"groups {r['n_groups']} | reply {rep!r} -> {numbers(rep, r['n_groups'])} | {r['question'][:100]}")
text = '\n'.join(lines)
open(f'{DIR}/teacher_first20.txt', 'w').write(text)
print(text)
""")
"""Cell 4b (2026-11-28, Decisions 20): the less strict teacher prompt (teacher_prompt_v2.json) tried on 40 training
prompts: cell 4's 20 (16 with a passage, among them a2-00057, a2-00129, a2-03883; the 4 near-miss cases) plus 20 more,
drawn here with a fixed seed: 9 with a passage the first teacher labeled "0", 5 where it picked groups, 3 more
no-passage prompts, and 3 questions naming a dog breed asked for a cat (drop_ids.txt), where "0" stays right.
The old replies are the first teacher's labels (ai-server/data/v8draft/labels.jsonl), written into the cell, so it needs
only train_prompts.jsonl in Drive. It loads the same teacher (same revision) with transformers in 4-bit, never vLLM,
so it works on a fresh runtime."""
import random
DATA = os.path.join(HERE, "..", "data", "v8draft")
_rows = [json.loads(l) for l in open(os.path.join(DATA, "colab", "train_prompts.jsonl"), encoding="utf-8")]
_old = {l["id"]: l["reply"] for l in map(json.loads, open(os.path.join(DATA, "labels.jsonl"), encoding="utf-8"))}
_drop = set(open(os.path.join(DATA, "drop_ids.txt"), encoding="utf-8").read().split())
_teacher = json.load(open(os.path.join(DATA, "teacher_version.json"), encoding="utf-8"))
PROMPT2 = json.load(open(os.path.join(HERE, "teacher_prompt_v2.json"), encoding="utf-8"))
_first = [r["id"] for r in _rows if r.get("first20")]
_rest = sorted((r for r in _rows if not r.get("first20")), key=lambda r: r["id"])
_rng = random.Random("teacher-v2-40")
def _draw(pool, n): return [r["id"] for r in _rng.sample(sorted(pool, key=lambda r: r["id"]), n)]
_more = (_draw([r for r in _rest if r["kind"] == "answer" and r["id"] not in _drop and _old[r["id"]].strip() == "0"], 9)
         + _draw([r for r in _rest if r["kind"] == "answer" and r["id"] not in _drop and _old[r["id"]].strip() != "0"], 5)
         + _draw([r for r in _rest if r["kind"] == "nearMiss" and r["id"] not in _drop], 3)
         + _draw([r for r in _rest if r["id"] in _drop and r["id"] in _old], 3))
CASES40 = [{"id": i, "set": "first 20" if i in _first else "20 more", "old": _old[i]} for i in _first + _more]
assert len(CASES40) == 40 and len({c["id"] for c in CASES40}) == 40
for need in ["a2-00057", "a2-00129", "a2-03883"]: assert need in _first

code(r"""# Cell 4b: the LESS STRICT teacher prompt on 40 cases, old and new replies side by side (10-15 minutes)
# Run this on a FRESH runtime (Runtime -> Disconnect and delete runtime, check T4 GPU, then run only this cell).
# It doesn't need cells 1-4: it connects Drive, installs what it needs and loads the teacher itself, with transformers
# in 4-bit (never vLLM). It only reads train_prompts.jsonl in Drive and writes teacher_v2_40.txt there. No label changes.
import os, json, re, subprocess, sys
if 'model' in globals() or 'llm' in globals():
    raise SystemExit('A teacher is already loaded (cell 3). Runtime -> Restart session first, then run only this cell.')
from google.colab import drive
drive.mount('/content/drive')
DIR = '/content/drive/MyDrive/furfriends-v8draft'
gpu = subprocess.run(['nvidia-smi', '--query-gpu=name', '--format=csv,noheader'], capture_output=True, text=True).stdout.strip()
if not gpu: raise SystemExit('NO GPU: Runtime -> Change runtime type -> T4 GPU, then run this cell again')
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'bitsandbytes', 'accelerate'], check=True)
import torch
from transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig
MODEL, REVISION = %(model)r, %(revision)r     # the same teacher as the first labels (teacher_version.json)
PROMPT2 = %(prompt)s
CASES = %(cases)s
tok = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
tok.padding_side = 'left'
model = AutoModelForCausalLM.from_pretrained(MODEL, revision=REVISION, device_map='auto',
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.float16))
rows = {r['id']: r for r in map(json.loads, open(f'{DIR}/train_prompts.jsonl', encoding='utf-8'))}
def new_messages(r):
    sys_m, user_m = r['messages']
    assert user_m['content'].endswith(PROMPT2['ask_old']), r['id']
    return [{'role': 'system', 'content': PROMPT2['system']},
            {'role': 'user', 'content': user_m['content'][:-len(PROMPT2['ask_old'])] + PROMPT2['ask_new']}]
def numbers(reply, n_groups):
    nums = [int(x) for x in re.findall(r'\d+', reply)]
    if nums == [0]: return [0]
    if not nums or any(x < 1 or x > n_groups for x in nums): return None
    return sorted(set(nums))
replies = []
for i in range(0, len(CASES), 8):
    batch = [rows[c['id']] for c in CASES[i:i + 8]]
    enc = tok([tok.apply_chat_template(new_messages(r), tokenize=False, add_generation_prompt=True) for r in batch], return_tensors='pt', padding=True).to(model.device)
    with torch.no_grad():
        gen = model.generate(**enc, max_new_tokens=24, do_sample=False)   # 24, not 12: the first run cut off '5,10,11,12,1'
    replies += [tok.decode(g[enc['input_ids'].shape[1]:], skip_special_tokens=True).strip() for g in gen]
lines, count = [], {}
for c, rep in zip(CASES, replies):
    r = rows[c['id']]
    old, new = numbers(c['old'], r['n_groups']), numbers(rep, r['n_groups'])
    kind = 'breed of the other animal' if c.get('breed') else r['kind']
    k = count.setdefault(kind, {'cases': 0, 'old said 0': 0, 'new says 0': 0, 'new unusable': 0})
    k['cases'] += 1; k['old said 0'] += old == [0]; k['new says 0'] += new == [0]; k['new unusable'] += new is None
    lines.append(f"{c['id']} | {c['set']} | {r['species'] or 'no pet'} | {kind} | groups {r['n_groups']} | "
                 f"OLD {c['old']!r} -> {old} | NEW {rep!r} -> {new} | {r['question'][:90]}")
text = '\n'.join(lines) + '\n\nCounts: ' + json.dumps(count)
open(f'{DIR}/teacher_v2_40.txt', 'w', encoding='utf-8').write(text)
print(text)
print('\nCopy everything above and send it to Claude (also saved in Drive as teacher_v2_40.txt).')
""" % {"model": _teacher["model"], "revision": _teacher["revision"], "prompt": json.dumps({k: PROMPT2[k] for k in ["system", "ask_old", "ask_new"]}, indent=1, ensure_ascii=False),
       "cases": "[" + chr(10) + "".join(f" {c!r},{chr(10)}" for c in [{**c, **({"breed": True} if c["id"] in _drop else {})} for c in CASES40]) + "]"})
code(r"""# Cell 5: label the rest, saving to Drive every 50 (10-25 min with vLLM). Safe to run again after a disconnect.
OUT = f'{DIR}/labels.jsonl'
done = {json.loads(l)['id'] for l in open(OUT)} if os.path.exists(OUT) else set()
todo = [r for r in ROWS if r['id'] not in done]
print(f'{len(done)} already labeled, {len(todo)} to go')
start = time.time()
for i in range(0, len(todo), 50):
    batch = todo[i:i + 50]
    replies = teach(batch)
    with open(OUT, 'a') as f:
        for r, rep in zip(batch, replies):
            f.write(json.dumps({'id': r['id'], 'reply': rep, 'numbers': numbers(rep, r['n_groups'])}) + '\n')
    print(f'{len(done) + i + len(batch)}/{len(ROWS)} labeled, {time.time() - start:.0f} s', flush=True)
labels = [json.loads(l) for l in open(OUT)]
print(f"Done: {len(labels)} labels in Drive (labels.jsonl); {sum(l['numbers'] is None for l in labels)} replies weren't usable numbers")
""")
code(r"""# Cell 6: train v8-draft (10-25 minutes). FIRST: Runtime -> Restart session, then run cell 1 again, then this cell.
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'transformers==4.57.0', 'peft==0.17.1', 'trl==0.23.1',
                'accelerate==1.10.1', 'datasets==4.1.1'], check=True)
import glob, shutil, torch
from datasets import Dataset
from peft import LoraConfig
from trl import SFTConfig, SFTTrainer
BASE = 'Qwen/Qwen2.5-0.5B-Instruct'          # the model v6 started from (public, Apache 2.0); not v6's weights
rows = {r['id']: r for r in map(json.loads, open(f'{DIR}/train_prompts.jsonl'))}
drop = set(open(f'{DIR}/drop_ids.txt').read().split()) if os.path.exists(f'{DIR}/drop_ids.txt') else set()
data, why = [], {}
for l in map(json.loads, open(f'{DIR}/labels.jsonl')):
    r = rows.get(l['id'])
    reason = ('not a training prompt' if r is None else 'dropped by the check (drop_ids.txt)' if l['id'] in drop
              else 'reply was not usable numbers' if l['numbers'] is None
              else 'no-passage question but the teacher picked a group' if r['kind'] == 'nearMiss' and l['numbers'] != [0] else None)
    if reason:
        why[reason] = why.get(reason, 0) + 1
        continue
    data.append({'prompt': r['messages'], 'completion': [{'role': 'assistant', 'content': ','.join(map(str, l['numbers']))}]})
print(f'{len(data)} training examples; left out: {why}')
CKPT = f'{DIR}/v8-draft-checkpoints'
config = SFTConfig(output_dir=CKPT, num_train_epochs=1, per_device_train_batch_size=4, gradient_accumulation_steps=4,
                   learning_rate=2e-4, lr_scheduler_type='cosine', logging_steps=10, save_strategy='steps', save_steps=20,
                   save_total_limit=2, fp16=False, bf16=False, max_length=1024, completion_only_loss=True,
                   gradient_checkpointing=False, report_to=[], model_init_kwargs={'dtype': torch.float32})   # v6's settings
lora = LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, task_type='CAUSAL_LM', target_modules=['q_proj', 'k_proj', 'v_proj', 'o_proj'])
trainer = SFTTrainer(model=BASE, args=config, train_dataset=Dataset.from_list(data), peft_config=lora)
resume = bool(glob.glob(f'{CKPT}/checkpoint-*'))
print('Resuming from the last save in Drive' if resume else 'Starting')
trainer.train(resume_from_checkpoint=resume or None)
ADAPTER = f'{DIR}/v8-draft-adapter'
trainer.save_model(ADAPTER)
trainer.processing_class.save_pretrained(ADAPTER)
json.dump({'base': BASE, 'examples': len(data), 'left_out': why, 'settings': 'v6: LoRA r16 alpha32 dropout 0.05, attention layers, lr 2e-4 cosine, 1 epoch, batch 4x4, fp32, max length 1024',
           'libraries': {p: __import__('importlib.metadata').metadata.version(p) for p in ['torch', 'transformers', 'peft', 'trl']}},
          open(f'{ADAPTER}/v8_draft_info.json', 'w'), indent=1)
shutil.make_archive(ADAPTER, 'zip', ADAPTER)
print('Saved v8-draft-adapter.zip in Drive')
""")
code(r"""# Cell 7 (optional): run v8-draft on the test questions here too (2-4 minutes) -> test_numbers.jsonl in Drive
from transformers import AutoTokenizer, AutoModelForCausalLM
from peft import PeftModel
tok = AutoTokenizer.from_pretrained(f'{DIR}/v8-draft-adapter')
tok.padding_side = 'left'
student = PeftModel.from_pretrained(AutoModelForCausalLM.from_pretrained('Qwen/Qwen2.5-0.5B-Instruct', dtype=torch.float32).to('cuda'), f'{DIR}/v8-draft-adapter').eval()
tests = [json.loads(l) for l in open(f'{DIR}/test_prompts.jsonl')]
with open(f'{DIR}/test_numbers.jsonl', 'w') as f:
    for i in range(0, len(tests), 16):
        batch = tests[i:i + 16]
        enc = tok([tok.apply_chat_template(r['messages'], tokenize=False, add_generation_prompt=True) for r in batch], return_tensors='pt', padding=True).to('cuda')
        with torch.no_grad():
            gen = student.generate(**enc, max_new_tokens=12, do_sample=False)
        for r, g in zip(batch, gen):
            f.write(json.dumps({'id': r['id'], 'kind': r['kind'], 'reply': tok.decode(g[enc['input_ids'].shape[1]:], skip_special_tokens=True).strip()}) + '\n')
print('Saved test_numbers.jsonl in Drive')
""")

nb = {"cells": CELLS, "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"},
      "kernelspec": {"name": "python3", "display_name": "Python 3"}, "language_info": {"name": "python"}},
      "nbformat": 4, "nbformat_minor": 0}
for c in nb["cells"]:
    c["source"] = c["source"].strip("\n").splitlines(keepends=True)
path = os.path.join(HERE, "v8_draft.ipynb")
json.dump(nb, open(path, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("Wrote", path, len(CELLS), "cells")

# A notebook with only cell 4b (user's request, 2026-11-28: cell 4 kept being run by mistake). Same cell, same code.
cell4b = [c for c in nb["cells"] if "".join(c["source"]).startswith("# Cell 4b:")]
assert len(cell4b) == 1
note = {"cell_type": "markdown", "metadata": {}, "source": ["**Teacher check (cell 4b only):** on a fresh T4 GPU runtime, run the one cell below and send Claude everything it prints."]}
nb4b = {**nb, "cells": [note, cell4b[0]]}
path4b = os.path.join(HERE, "teacher_check_4b.ipynb")
json.dump(nb4b, open(path4b, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("Wrote", path4b, len(nb4b["cells"]), "cells")
