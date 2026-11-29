"""Writes ai-server/colab/v8draft3.ipynb: train v8-draft-3 on Colab's free T4 (redefense plan, Decisions 31).

    python ai-server/colab/make_v8draft3_notebook.py

v8-draft-3 = v8-draft-2's data and settings, with ONE change: each training prompt's group numbers are shuffled with a
fixed seed, so a group's number no longer tells where it is in the prompt (v8-draft-2 leaned on "1,2,3,4": Decisions 22).
  - The groups stay where they are (passage order, so the text reads the same); only the numbers in front of them are
    swapped, by one permutation per prompt (random.Random("v8-draft-3:" + id)).
  - The labels are the existing labels_v4.jsonl, mapped through the same permutation (no teacher re-run). "0" stays
    "0"; labels that broke the 1-to-4 rule (numbers null) are left out, as before. Numbers are written in increasing order.
  - Training: the same cell as v8-draft-2 (relabel_v4.ipynb cell 2): Qwen2.5-0.5B-Instruct, LoRA r 16, alpha 32,
    dropout 0.05, attention layers, lr 2e-4 cosine, 1 epoch, batch 1 x 16, fp32, max length 1,024, the same library
    versions.
The shuffle is run here too, and its fingerprint (SHA-256 of the shuffled examples) is written into the notebook, so
Colab checks it made exactly the same data before it trains.
"""
import hashlib
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "..", "data", "v8draft2")

SHUFFLE = r'''
import json, random, re, hashlib
SEED = 'v8-draft-3'
MARK = re.compile(r'(?m)^\[(\d+)\] ')

def shuffled(rows, labels):
    """The training examples with each prompt's group numbers shuffled, and the labels mapped the same way."""
    by_id = {r['id']: r for r in rows}
    data, maps, why = [], {}, {}
    for l in labels:
        r = by_id.get(l['id'])
        reason = 'not a training prompt' if r is None else "teacher's reply broke the 1-4 rule" if l['numbers'] is None else None
        if reason:
            why[reason] = why.get(reason, 0) + 1
            continue
        user = r['messages'][1]['content']
        nums = [int(x) for x in MARK.findall(user)]
        assert nums == list(range(1, len(nums) + 1)), r['id']          # groups numbered 1..N in order
        new = list(range(1, len(nums) + 1))
        random.Random(f'{SEED}:{r["id"]}').shuffle(new)
        perm = {old: new[old - 1] for old in nums}                      # old number -> new number
        text = MARK.sub(lambda m: f'[{perm[int(m.group(1))]}] ', user)
        chosen = [] if l['numbers'] == [0] else l['numbers']           # "0" (no group answers) is stored as [0]
        assert all(n in perm for n in chosen), r['id']
        picked = sorted(perm[n] for n in chosen)
        messages = [r['messages'][0], {**r['messages'][1], 'content': text}]
        data.append({'prompt': messages, 'completion': [{'role': 'assistant', 'content': ','.join(map(str, picked)) or '0'}]})
        maps[r['id']] = perm
    return data, maps, why

def fingerprint(data):
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()
'''

# Run the shuffle here, for the fingerprint and the counts.
ns = {}
exec(SHUFFLE, ns)
rows = [json.loads(l) for l in open(os.path.join(D, "colab", "train_prompts_v4.jsonl"), encoding="utf-8") if l.strip()]
labels = [json.loads(l) for l in open(os.path.join(D, "labels_v4.jsonl"), encoding="utf-8") if l.strip()]
data, maps, why = ns["shuffled"](rows, labels)
FP = ns["fingerprint"](data)
def habit(answers):   # answers that are "1", "1,2", "1,2,3"...: the first numbers in a row
    return sum(1 for a in answers if a != "0" and a.split(",") == [str(i) for i in range(1, len(a.split(",")) + 1)])
before = [",".join(map(str, l["numbers"])) or "0" for l in labels if l["numbers"] is not None and l["id"] in {r["id"] for r in rows}]
after = [d["completion"][0]["content"] for d in data]
STATS = {"examples": len(data), "left_out": why, "fingerprint": FP, "habit_before": habit(before), "habit_after": habit(after),
         "zero": sum(a == "0" for a in after)}

CELL = r'''# v8-draft-3: shuffle the group numbers, then train (about 15-25 minutes on a T4)
# Run on a FRESH runtime with a T4 GPU, only this cell. It reads train_prompts_v4.jsonl and labels_v4.jsonl from the
# Drive folder furfriends-v8draft, and writes the shuffled data and v8-draft-3-adapter.zip there. Safe to run again
# after a disconnect: training carries on from its last save in Drive.
import os, json, glob, shutil, subprocess, sys
from google.colab import drive
drive.mount('/content/drive')
DIR = '/content/drive/MyDrive/furfriends-v8draft'
for f in ['train_prompts_v4.jsonl', 'labels_v4.jsonl']:
    if not os.path.exists(f'{DIR}/{f}'): raise SystemExit(f'Put {f} in My Drive/furfriends-v8draft first')
gpu = subprocess.run(['nvidia-smi', '--query-gpu=name', '--format=csv,noheader'], capture_output=True, text=True).stdout.strip()
if not gpu: raise SystemExit('NO GPU: Runtime -> Change runtime type -> T4 GPU, then run this cell again')
print('GPU:', gpu)
''' + SHUFFLE + r'''
rows = [json.loads(l) for l in open(f'{DIR}/train_prompts_v4.jsonl', encoding='utf-8') if l.strip()]
labels = [json.loads(l) for l in open(f'{DIR}/labels_v4.jsonl', encoding='utf-8') if l.strip()]
data, maps, why = shuffled(rows, labels)
EXPECTED = ''' + repr(FP) + r'''   # made on the PET computer from the same two files
fp = fingerprint(data)
print(f'{len(data)} training examples (expected ''' + str(len(data)) + r'''); left out: {why}')
if fp != EXPECTED:
    raise SystemExit(f'The shuffled data differs from the one made on the PET computer ({fp[:12]} vs {EXPECTED[:12]}). '
                     'Check that the two files in Drive are the ones from the PET folder. Nothing was trained.')
print('Shuffled data matches the PET computer (fingerprint ' + fp[:12] + ')')
with open(f'{DIR}/train_v8draft3.jsonl', 'w', encoding='utf-8') as f:
    for d in data: f.write(json.dumps(d, ensure_ascii=False) + '\n')
json.dump(maps, open(f'{DIR}/number_maps_v8draft3.json', 'w'))   # old -> new group number, per prompt

subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'transformers==4.57.0', 'peft==0.17.1', 'trl==0.23.1',
                'accelerate==1.10.1', 'datasets==4.1.1'], check=True)
import torch
from datasets import Dataset
from peft import LoraConfig
from trl import SFTConfig, SFTTrainer
BASE = 'Qwen/Qwen2.5-0.5B-Instruct'          # the model v6, v8-draft and v8-draft-2 started from (public, Apache 2.0)
CKPT = f'{DIR}/v8-draft-3-checkpoints'
config = SFTConfig(output_dir=CKPT, num_train_epochs=1, per_device_train_batch_size=1, gradient_accumulation_steps=16,
                   learning_rate=2e-4, lr_scheduler_type='cosine', logging_steps=10, save_strategy='steps', save_steps=20,
                   save_total_limit=2, fp16=False, bf16=False, max_length=1024, completion_only_loss=True,
                   gradient_checkpointing=False, report_to=[], model_init_kwargs={'dtype': torch.float32})   # v8-draft-2's settings
lora = LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, task_type='CAUSAL_LM', target_modules=['q_proj', 'k_proj', 'v_proj', 'o_proj'])
trainer = SFTTrainer(model=BASE, args=config, train_dataset=Dataset.from_list(data), peft_config=lora)
resume = bool(glob.glob(f'{CKPT}/checkpoint-*'))
print('Resuming from the last save in Drive' if resume else 'Starting')
trainer.train(resume_from_checkpoint=resume or None)
ADAPTER = f'{DIR}/v8-draft-3-adapter'
trainer.save_model(ADAPTER)
trainer.processing_class.save_pretrained(ADAPTER)
json.dump({'base': BASE, 'examples': len(data), 'left_out': why, 'labels': 'labels_v4.jsonl (split approach), group numbers shuffled',
           'shuffle': {'seed': SEED, 'per_prompt': 'random.Random(seed + ":" + id).shuffle', 'fingerprint': fp},
           'settings': 'LoRA r16 alpha32 dropout 0.05, attention layers, lr 2e-4 cosine, 1 epoch, batch 1x16, fp32, max length 1024',
           'libraries': {p: __import__('importlib.metadata').metadata.version(p) for p in ['torch', 'transformers', 'peft', 'trl']}},
          open(f'{ADAPTER}/v8_draft_3_info.json', 'w'), indent=1)
shutil.make_archive(ADAPTER, 'zip', ADAPTER)
print('Saved v8-draft-3-adapter.zip in Drive. Send Claude the last lines above (examples, loss, steps, time).')
'''

GUIDE = f"""**v8-draft-3 (one cell, fresh T4).** v8-draft-2's data and settings, with the group numbers in each prompt shuffled
(fixed seed), so the model can't lean on "1,2,3,4". The labels are the existing ones, renumbered the same way: the teacher
isn't run again.

1. In Google Drive, open the folder **My Drive/furfriends-v8draft** (the one used for v8-draft-2). Make sure it has
   **train_prompts_v4.jsonl** and **labels_v4.jsonl**. They may already be there from v8-draft-2; if not, upload the two
   files from the Desktop folder **v8-draft-3-input**.
2. Runtime → Change runtime type → **T4 GPU** → Save. If anything ran before: Runtime → Restart session.
3. Run the one cell below. It asks for Drive access once (allow it).
4. It first checks that the shuffled data matches the one made on the PET computer ({STATS['examples']} examples,
   fingerprint {FP[:12]}). If not, it stops without training.
5. Training takes about 15-25 minutes ({STATS['examples']} examples, about {-(-STATS['examples'] // 16)} steps). If Colab
   disconnects, run the cell again: it carries on from the last save.
6. When it prints "Saved v8-draft-3-adapter.zip in Drive", send Claude the last lines (examples, loss, steps, time), and
   download **v8-draft-3-adapter.zip** from the Drive folder.
"""

nb = {"nbformat": 4, "nbformat_minor": 0,
      "metadata": {"accelerator": "GPU", "colab": {"gpuType": "T4", "provenance": []},
                   "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}},
      "cells": [{"cell_type": "markdown", "metadata": {}, "source": GUIDE.splitlines(True)},
                {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": CELL.strip("\n").splitlines(True)}]}
json.dump(nb, open(os.path.join(HERE, "v8draft3.ipynb"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
json.dump(STATS, open(os.path.join(D, "v8draft3_shuffle_stats.json"), "w", encoding="utf-8"), indent=1)
print(json.dumps(STATS, indent=1))
