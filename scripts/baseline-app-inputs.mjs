/* The 280 test prompts as owner messages for the app (redefense plan, day 2, task 5): the same questions, turns and
   pets the offline baseline had (scripts/v8draft-prompts.mjs --v8draft2 --tests-only), for
   scripts/harness/app-ask.run.js on baseline-live, which runs the app's own askAssistant on them.

     npx vite-node scripts/baseline-app-inputs.mjs <out.json>

   benchmark: the case's turns; the offline run searched with the case's animal (c.species) and no pet, which in the
     app means a selected pet of that animal: the offline run's simulated pets Tagpi (dog) and Ming (cat), whose names
     are in no question. No animal: no pet.
   petTest:   the eval pet v6 answered for, aged as of today (simPets.mjs asOfToday), as the offline run did.
   new100:    the question alone, no pet. */
import { readFileSync, writeFileSync } from "node:fs";
import { asOfToday } from "./simPets.mjs";

const jsonl = (f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const SIM = {
  dog: { id: "sim8-bantay", name: "Tagpi", species: "Dog", breed: "Aspin", gender: "Male", ageYears: 3, ageMonths: 0, weights: [{ date: "2026-10-20", kg: 14.2 }], medical: [] },
  cat: { id: "sim8-ming", name: "Ming", species: "Cat", breed: "Puspin", gender: "Female", ageYears: 2, ageMonths: 0, weights: [{ date: "2026-11-01", kg: 3.6 }], medical: [] },
};
const out = [];
for (const c of jsonl("ai-server/data/retrieval_eval.jsonl")) out.push({ id: c.id, kind: "benchmark", turns: c.turns, pet: c.species ? SIM[c.species] : null });
const evalPets = JSON.parse(readFileSync("ai-server/data/training_pets.json", "utf8")).pets.filter((p) => p.split === "eval");
const cases = new Map([...jsonl("ai-server/data/retrieval_eval.jsonl"), ...jsonl("ai-server/data/heldout_eval.jsonl"), ...jsonl("ai-server/data/sprint_eval.jsonl")].map((c) => [c.id, c]));
for (const a of jsonl("ai-server/results/pets/answers-v6final.jsonl")) {
  const cut = a.id.indexOf("-");
  const pet = asOfToday(evalPets.find((p) => p.id.startsWith(a.id.slice(0, cut))));
  out.push({ id: a.id, kind: "petTest", turns: cases.get(a.id.slice(cut + 1)).turns, pet });
}
for (const r of jsonl("ai-server/data/a2/test_real_100.jsonl")) out.push({ id: r.id, kind: "new100", turns: [r.text], pet: null });
const ids = new Set(jsonl("ai-server/data/v8draft2/test_prompts.jsonl").map((t) => t.id));
if (out.length !== ids.size || out.some((o) => !ids.has(o.id))) throw new Error(`Not the 280 test prompts: ${out.length}`);
writeFileSync(process.argv[2], JSON.stringify(out));
console.log({ prompts: out.length, withPet: out.filter((o) => o.pet).length });
