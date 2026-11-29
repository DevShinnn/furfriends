/* Is v8-draft-2's "1,2,3,4" habit gone in v8-draft-3? (redefense plan, day 2; Decisions 22 measured it for v8-draft-2.)

     node scripts/v8draft3-habit.mjs   → ai-server/results/v8draft2/habit-v8draft3.json

   Counted on the test replies that pick at least one group (answers-*.jsonl, V8_SET=v8draft2):
     numbers  the reply as the model wrote it is "1", "1,2", "1,2,3"... (the first numbers in a row); "1,2,3,4" exactly
     position the groups it picked, in passage order, are the first ones in a row (group 1, 1-2, 1-3...); and "1-4" exactly
   v8-draft-2 saw groups numbered in passage order, so for it the two are the same. v8-draft-3 saw shuffled numbers
   (ai-server/v8draft3_test_prompts.py): "numbers" is the habit of writing 1,2,3,4; "position" is the habit of picking the
   first groups in the text, which shuffling the numbers doesn't remove. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const R = "ai-server/results/v8draft2";
const jsonl = (f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const firstRun = (ns) => ns.length > 0 && ns.every((n, i) => n === i + 1);
const nums = (raw) => [...String(raw).matchAll(/\d+/g)].map((m) => Number(m[0]));

function habit(file) {
  const picked = jsonl(file).filter((r) => r.usable && r.numbers?.length);
  const written = picked.map((r) => [...new Set(nums(r.raw))].sort((a, b) => a - b));
  return {
    repliesPickingGroups: picked.length,
    numbers: { firstInARow: written.filter(firstRun).length, exactly1234: written.filter((w) => w.join() === "1,2,3,4").length },
    position: { firstInARow: picked.filter((r) => firstRun(r.numbers)).length, exactly1to4: picked.filter((r) => r.numbers.join() === "1,2,3,4").length,
      includeFirstGroup: picked.filter((r) => r.numbers.includes(1)).length },
  };
}

const out = { made: new Date().toISOString(), v8draft2: habit(`${R}/answers-v8draft2.jsonl`) };
if (existsSync(`${R}/answers-v8draft3.jsonl`)) out.v8draft3 = habit(`${R}/answers-v8draft3.jsonl`);
else out.v8draft3 = "not run yet (needs v8-draft-3-adapter.zip)";
writeFileSync(`${R}/habit-v8draft3.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
