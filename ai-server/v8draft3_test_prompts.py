"""v8-draft-3's test prompts (redefense plan, day 2): the 280 v8-draft-2 test prompts with each prompt's group numbers
shuffled by the same method and seed as its training data (colab/make_v8draft3_notebook.py), so the test asks the
same thing the training did: a group's number says nothing about where it is.

    python ai-server/v8draft3_test_prompts.py
      -> data/v8draft2/test_prompts_v8draft3.jsonl     the prompts, numbers shuffled (same ids, kinds, system prompt)
         data/v8draft2/test_number_maps_v8draft3.json  per prompt: old (passage-order) number -> shown number
         data/v8draft2/v8draft3_test_shuffle_stats.json

  - One permutation per prompt: random.Random("v8-draft-3:" + id).shuffle(1..N), as in training. The groups stay in
    passage order (the text reads the same); only the numbers in front of them change. Prompts without groups (123)
    are unchanged.
  - Then: V8DRAFT_PROMPTS=data/v8draft2/test_prompts_v8draft3.jsonl V8DRAFT_ADAPTER=adapters/v8-draft-3
    V8DRAFT_OUT=results/v8draft2/test_numbers-v8draft3-shown.jsonl python ai-server/v8draft_answer.py, and
    V8_SET=v8draft2 npx vite-node scripts/v8draft-replies.mjs v8draft3 ai-server/results/v8draft2/test_numbers-v8draft3-shown.jsonl,
    which maps the model's numbers back to passage order before building the answers.
"""
import hashlib
import json
import os
import random
import re

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "data", "v8draft2")
SEED = "v8-draft-3"
MARK = re.compile(r"(?m)^\[(\d+)\] ")


def shuffle_prompt(row):
    user = row["messages"][1]["content"]
    nums = [int(x) for x in MARK.findall(user)]
    assert nums == list(range(1, len(nums) + 1)), row["id"]
    new = list(range(1, len(nums) + 1))
    random.Random(f"{SEED}:{row['id']}").shuffle(new)
    perm = {old: new[old - 1] for old in nums}
    text = MARK.sub(lambda m: f"[{perm[int(m.group(1))]}] ", user)
    return {**row, "messages": [row["messages"][0], {**row["messages"][1], "content": text}]}, perm


def main():
    rows = [json.loads(l) for l in open(os.path.join(D, "test_prompts.jsonl"), encoding="utf-8") if l.strip()]
    out, maps = [], {}
    for r in rows:
        s, perm = shuffle_prompt(r)
        out.append(s)
        maps[r["id"]] = perm
    body = "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in out)
    open(os.path.join(D, "test_prompts_v8draft3.jsonl"), "w", encoding="utf-8", newline="\n").write(body)
    json.dump(maps, open(os.path.join(D, "test_number_maps_v8draft3.json"), "w", encoding="utf-8"))
    with_groups = [p for p in maps.values() if p]
    stats = {"prompts": len(out), "with_groups": len(with_groups), "without_groups": len(out) - len(with_groups),
             "group_1_still_numbered_1": sum(p[1] == 1 for p in with_groups),
             "unchanged_numbering": sum(all(k == v for k, v in p.items()) for p in with_groups),
             "seed": SEED, "fingerprint": hashlib.sha256(body.encode("utf-8")).hexdigest()}
    json.dump(stats, open(os.path.join(D, "v8draft3_test_shuffle_stats.json"), "w", encoding="utf-8"), indent=1)
    print(json.dumps(stats, indent=1))


if __name__ == "__main__":
    main()
