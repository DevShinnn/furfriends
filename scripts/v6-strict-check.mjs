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
   Also counted: the word rule with the passages only (no owner's words or pet details), as the request first put it. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { strictCheck } from "../src/lib/strictCheck.js";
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

const out = rows.map((r) => {
  const capped = r.tokens >= tokens.cappedFrom;
  const c = strictCheck(r.answer, r.sources, { context: r.context, capped });
  const bare = strictCheck(r.answer, r.sources, { capped });
  return { set: r.set, id: r.id, blocked: !c.ok, problems: c.problems, unknown: c.unknown, tokens: r.tokens,
    blockedWithoutContext: !bare.ok, unknownWithoutContext: bare.unknown, answer: r.answer };
});
const reasons = (list) => ({
  words: list.filter((r) => r.problems.some((p) => p.startsWith("words"))).length,
  repeatedLine: list.filter((r) => r.problems.some((p) => p.startsWith("line repeated"))).length,
  cutOff: list.filter((r) => r.problems.some((p) => p.startsWith("cut off"))).length,
  lengthCap: list.filter((r) => r.problems.some((p) => p.startsWith("stopped"))).length,
});
const summary = Object.fromEntries(["benchmark", "petTest", "test100"].map((s) => {
  const list = out.filter((r) => r.set === s), b = list.filter((r) => r.blocked);
  return [s, { shownToday: list.length, blocked: b.length, byRule: reasons(b), blockedWithoutContext: list.filter((r) => r.blockedWithoutContext).length }];
}));
summary.all = { shownToday: out.length, blocked: out.filter((r) => r.blocked).length, byRule: reasons(out.filter((r) => r.blocked)),
  blockedWithoutContext: out.filter((r) => r.blockedWithoutContext).length };
summary.goose = Object.fromEntries(GOOSE.map((id) => [id, out.find((r) => r.id === id)?.blocked ?? "not shown today"]));
summary.otherBlocked = out.filter((r) => r.blocked && !GOOSE.includes(r.id)).length;
writeFileSync(join(R, "v6check", "strict-check.json"), JSON.stringify({ made: new Date().toISOString(), summary, rows: out }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const r of out.filter((x) => x.blocked && !GOOSE.includes(x.id)))
  console.log(`\n[${r.set} ${r.id}] ${r.problems.join(" | ")}\n${r.answer.slice(0, 400).replace(/\n/g, " / ")}${r.answer.length > 400 ? " ..." : ""}`);
