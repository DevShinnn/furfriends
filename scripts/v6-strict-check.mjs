/* The strict check (src/lib/strictCheck.js) on every saved v6 answer the app shows today (2026-11-28).

     python scripts/v6-answer-tokens.py        (once: token counts, needs ai-server/exports/furfriends-rag-v6)
     npx vite-node scripts/v6-strict-check.mjs  → ai-server/results/v6check/strict-check.json, and counts

   "Shown today" = the answer passed the app's current check (checkAnswer, and for the pet test the rest of what
   assistant.js does), so the owner sees v6's answer and not the search answer:
     - benchmark: answer-eval-cmp-v6final-rescored.json, generated (the 99 scored), passages from eval-prompts-v6cmp.jsonl;
     - pet test: v6check/answers-v6final.jsonl (v6's raw answers), shown = accepted and not declined in
       pets-eval-v6final.json; passages and pet from pets-full-final.jsonl; context as scripts/eval-pets.mjs builds it;
     - the locked 100: v6check/v6-test100-answers.jsonl, shown = checkOk; passages from v6-test100-prompts.jsonl.
   Each answer is checked as assistant.js would: the model's pet notes taken out (stripPetNotes), the passages sent,
   the context (pet details and the owner's words), capped = 259 or more tokens (tokens.json).
   Both variants of the word rule (strictCheck.js): 1, the passages sent word for word; 2 (what the app uses), the whole
   library and other forms of the same word. Also counted: variant 1 with the passages only (no owner's words or pet
   details), as the request first put it. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { libraryWords, strictCheck } from "../src/lib/strictCheck.js";
import { decodeIndex } from "../src/lib/knowledge.js";
import { stripPetNotes } from "../src/lib/petNotes.js";
import { conversation, describePet, petContext } from "../src/lib/prompt.js";
import { asOfToday } from "./simPets.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const R = join(ROOT, "ai-server", "results");
const read = (f) => readFileSync(join(R, f), "utf8");
const jsonl = (f) => read(f).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const tokens = JSON.parse(read("v6check/tokens.json"));
const GOOSE = ["a2-09581", "a2-01108", "a2-03057", "a2-03793"];
const userText = (messages) => messages.filter((m) => m.role === "user").map((m) => m.content).join("\n");

const rows = [];
// Benchmark
const benchPrompts = new Map(jsonl("eval-prompts-v6cmp.jsonl").filter((p) => p.policy === "evidence").map((p) => [p.id, p]));
for (const d of JSON.parse(read("answer-eval-cmp-v6final-rescored.json")).details.evidence) {
  if (!d.generated) continue;
  const p = benchPrompts.get(d.id);
  if (!p) throw new Error(`no benchmark prompt for ${d.id}`);
  rows.push({ set: "benchmark", id: d.id, answer: d.answer, sources: p.sources, context: userText(p.messages), tokens: tokens.benchmark[d.id] });
}
// Pet test
const petPrompts = new Map(jsonl("v6check/pets-full-final.jsonl").map((p) => [p.id, p]));
const petRaw = new Map(jsonl("v6check/answers-v6final.jsonl").map((a) => [a.id, a.answer]));
const stored = JSON.parse(readFileSync(join(ROOT, "ai-server/data/training_pets.json"), "utf8")).pets;
for (const r of JSON.parse(read("v6check/pets-eval-v6final.json")).rows) {
  if (!(r.accepted && !r.declined)) continue;
  const p = petPrompts.get(r.id), question = userText(p.messages);
  const ctx = petContext(asOfToday(stored.find((x) => x.id === p.pet)));
  const context = [describePet(ctx), ...conversation([{ role: "user", content: question }]).map((m) => m.content)].join("\n");
  rows.push({ set: "petTest", id: r.id, answer: stripPetNotes(petRaw.get(r.id)), sources: p.sources, context, tokens: tokens.petTest[r.id] });
}
// The locked 100
const p100 = new Map(jsonl("v6check/v6-test100-prompts.jsonl").map((p) => [p.id, p]));
for (const a of jsonl("v6check/v6-test100-answers.jsonl")) {
  if (!a.checkOk) continue;
  const p = p100.get(a.id);
  rows.push({ set: "test100", id: a.id, answer: a.aiAnswer, sources: p.sources, context: userText(p.messages), tokens: tokens.test100[a.id] });
}

const library = libraryWords(decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8"))).entries);
const out = rows.map((r) => {
  const capped = r.tokens >= tokens.cappedFrom;
  const v1 = strictCheck(r.answer, r.sources, { context: r.context, capped });
  const v2 = strictCheck(r.answer, r.sources, { context: r.context, capped, library });
  const bare = strictCheck(r.answer, r.sources, { capped });
  return { set: r.set, id: r.id, tokens: r.tokens, goose: GOOSE.includes(r.id),
    variant1: { blocked: !v1.ok, problems: v1.problems }, variant2: { blocked: !v2.ok, problems: v2.problems },
    variant1WithoutContext: !bare.ok, answer: r.answer };
});
const reasons = (list, v) => Object.fromEntries([["words", "words"], ["repeatedLine", "line repeated"], ["cutOff", "cut off"], ["lengthCap", "stopped"]]
  .map(([k, start]) => [k, list.filter((r) => r[v].problems.some((p) => p.startsWith(start))).length]));
const count = (list, v) => { const b = list.filter((r) => r[v].blocked); return { blocked: b.length, byRule: reasons(b, v), goose: b.filter((r) => r.goose).length, other: b.filter((r) => !r.goose).length }; };
const summary = Object.fromEntries(["benchmark", "petTest", "test100", "all"].map((s) => {
  const list = s === "all" ? out : out.filter((r) => r.set === s);
  return [s, { shownToday: list.length, variant1: count(list, "variant1"), variant2: count(list, "variant2"),
    variant1WithoutContext: list.filter((r) => r.variant1WithoutContext).length }];
}));
summary.gooseBlocked = { variant1: Object.fromEntries(GOOSE.map((id) => [id, out.find((r) => r.id === id)?.variant1.blocked ?? "not shown today"])),
  variant2: Object.fromEntries(GOOSE.map((id) => [id, out.find((r) => r.id === id)?.variant2.blocked ?? "not shown today"])) };
writeFileSync(join(R, "v6check", "strict-check.json"), JSON.stringify({ made: new Date().toISOString(), summary, rows: out }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const v of ["variant1", "variant2"]) {
  console.log(`
=== ${v}: other answers blocked`);
  for (const r of out.filter((x) => x[v].blocked && !x.goose)) console.log(`[${r.set} ${r.id}] ${r[v].problems.join(" | ")}`);
}
for (const r of out.filter((x) => x.variant2.blocked && !x.goose)) console.log(`
--- ${r.id}
${r.answer.slice(-300)}`);
