/* A v8 draft's picks for the app harness (redefense plan, day 2, task 6): per test prompt, the groups the model chose,
   as { passage, units } (not numbers, so they still match where the A3 edits renumbered a prompt's groups).

     node scripts/v8-picks.mjs v8draft2|v8draft3 <out.json>   (from ai-server/results/v8draft2/answers-<v>.jsonl)

   Then on baseline-live: HARNESS_PICKS=<out.json> ... npx vitest run --config vitest.harness.config.js gives the
   answers the owner would see if the app used that model's choice instead of the baseline's picker. A reply the
   model got wrong (not group numbers) is picks: null, which the app treats as no group (the checked answer). */
import { readFileSync, writeFileSync } from "node:fs";

const [v, out] = process.argv.slice(2);
const jsonl = (f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const groups = new Map(jsonl("ai-server/data/v8draft2/test_groups.jsonl").map((m) => [m.id, m]));
const picks = {};
for (const a of jsonl(`ai-server/results/v8draft2/answers-${v}.jsonl`)) {
  const g = groups.get(a.id).groups;
  picks[a.id] = a.numbers === null ? null : a.numbers.map((n) => { const x = g.find((y) => y.n === n); return { passage: x.passage, units: x.units }; });
}
writeFileSync(out, JSON.stringify(picks));
console.log({ version: v, prompts: Object.keys(picks).length, unusable: Object.values(picks).filter((p) => p === null).length });
