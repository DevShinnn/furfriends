/* Does the baseline in the app give the offline baseline's answers on the 280 test prompts, through the app's OWN
   search, animal filter and evidence check (redefense plan, day 2, task 5)? scripts/baseline-app-check.mjs gave the
   app's picker the offline passages; this compares the whole chain.

     npx vite-node scripts/baseline-app-vs-offline.mjs <app answers.json> [<text_edits.csv>]   (the harness on
       baseline-live, inputs from scripts/baseline-app-inputs.mjs) → ai-server/results/v8draft2/baseline-app-vs-offline.json

   Per prompt: the passages sent (in order), the picked group numbers, the reply before display (one line each, as the
   guard checks it) and whether an answer was shown. Passages changed by the A3 text edits since the offline run
   (ai-server/data/passages/text_edits.csv, on main) are counted apart.
   The app answers as the owner sees them (with the checked-answer fallback, vet advice and pet notes) are kept in
   ai-server/results/v8draft2/answers-baseline-app.jsonl (made on baseline-live aa834b2 + the trace commit). */
import { readFileSync, writeFileSync } from "node:fs";
import { readCsv } from "./csv.mjs";

const jsonl = (f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const app = new Map(JSON.parse(readFileSync(process.argv[2], "utf8")).map((r) => [r.id, r]));
const groups = new Map(jsonl("ai-server/data/v8draft2/test_groups.jsonl").map((m) => [m.id, m]));
const offline = jsonl(process.argv[4] || "ai-server/results/v8draft2/answers-baseline.jsonl");
const edited = new Set(readCsv(process.argv[3] || "ai-server/data/passages/text_edits.csv").flatMap((r) => r.passage_ids.split(";").map((x) => x.trim().split("-")[0])));
const base = (id) => id.split("-")[0];

const rows = [];
for (const off of offline) {
  const a = app.get(off.id), t = a.trace || { step: "rule", passages: [], numbers: [], picked: "" };
  const offPassages = groups.get(off.id).passages;
  const samePassages = JSON.stringify(t.passages) === JSON.stringify(offPassages);
  const sameNumbers = JSON.stringify([...t.numbers].sort((x, y) => x - y)) === JSON.stringify([...(off.numbers || [])].sort((x, y) => x - y));
  const sameReply = t.picked === off.reply;
  const appShown = t.step === "picked";
  const touchesEdit = [...offPassages, ...t.passages].some((id) => edited.has(base(id)));
  rows.push({ id: off.id, kind: off.kind, step: t.step, samePassages, sameNumbers, sameReply, sameShown: appShown === off.shown,
    offShown: off.shown, appShown, touchesEdit, offPassages, appPassages: t.passages, offNumbers: off.numbers, appNumbers: t.numbers });
}
const same = (r) => r.samePassages && r.sameNumbers && r.sameReply && r.sameShown;
const count = (xs) => ({ prompts: xs.length, identical: xs.filter(same).length, samePassages: xs.filter((r) => r.samePassages).length,
  sameShown: xs.filter((r) => r.sameShown).length, differ: xs.filter((r) => !same(r)).length });
const differ = rows.filter((r) => !same(r));
const summary = {
  all: count(rows),
  byTest: Object.fromEntries(["benchmark", "petTest", "new100"].map((k) => [k, count(rows.filter((r) => r.kind === k))])),
  differOnEditedPassages: differ.filter((r) => r.touchesEdit).length,
  differOtherwise: differ.filter((r) => !r.touchesEdit).length,
  shown: { offline: rows.filter((r) => r.offShown).length, app: rows.filter((r) => r.appShown).length },
  appSteps: rows.reduce((c, r) => ({ ...c, [r.step]: (c[r.step] || 0) + 1 }), {}),
};
writeFileSync(process.argv[5] || "ai-server/results/v8draft2/baseline-app-vs-offline.json", JSON.stringify({ made: new Date().toISOString(), summary, differ }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const r of differ) console.log(r.touchesEdit ? "EDITED" : "OTHER ", r.id, r.kind, r.step, `passages ${r.samePassages ? "same" : r.offPassages.join(",") + " -> " + r.appPassages.join(",")}`,
  `numbers ${r.offNumbers?.join(",")} -> ${r.appNumbers.join(",")}`, `reply ${r.sameReply ? "same" : "differs"}`, `shown ${r.offShown} -> ${r.appShown}`);
