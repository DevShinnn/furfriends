/* v6 before and after the decoding guard (ai-server/guard_decoding.py), with the app's checks (2026-11-28).

     cd ai-server && python guard_eval.py   (both answers for every saved v6 prompt with passages)
     npx vite-node scripts/v6-guard-compare.mjs   → ai-server/results/v6guard/compare.json, counts and examples

   For each answer, what the owner would see, as assistant.js decides it today: v6's "couldn't find" is a decline;
   otherwise the answer is shown if checkAnswer and the strict check (variant 2, with the length cap) pass; an answer
   the guard stopped is blocked. Context (pet details, the owner's words) as in scripts/v6-strict-check.mjs.
   Not the forced re-ask after a decline: one answer per prompt. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkAnswer } from "../src/lib/evidence.js";
import { libraryWords, strictCheck } from "../src/lib/strictCheck.js";
import { decodeIndex } from "../src/lib/knowledge.js";
import { stripPetNotes } from "../src/lib/petNotes.js";
import { conversation, describePet, petContext } from "../src/lib/prompt.js";
import PROMPT from "../src/lib/aiPrompt.json";
import { asOfToday } from "./simPets.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const R = join(ROOT, "ai-server", "results");
const jsonl = (f) => readFileSync(join(R, f), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const GOOSE = ["a2-09581", "a2-01108", "a2-03057", "a2-03793"];
const CAP = 260;
const library = libraryWords(decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8"))).entries);
const stored = JSON.parse(readFileSync(join(ROOT, "ai-server/data/training_pets.json"), "utf8")).pets;
const userText = (messages) => messages.filter((m) => m.role === "user").map((m) => m.content).join("\n");

const prompts = new Map();
for (const p of jsonl("eval-prompts-v6cmp.jsonl").filter((x) => x.policy === "evidence")) prompts.set(`benchmark/${p.id}`, { p, context: userText(p.messages) });
for (const p of jsonl("v6check/pets-full-final.jsonl")) {
  const question = userText(p.messages), ctx = petContext(asOfToday(stored.find((x) => x.id === p.pet)));
  prompts.set(`petTest/${p.id}`, { p, context: [describePet(ctx), ...conversation([{ role: "user", content: question }]).map((m) => m.content)].join("\n") });
}
for (const p of jsonl("v6check/v6-test100-prompts.jsonl")) prompts.set(`test100/${p.id}`, { p, context: userText(p.messages) });

const declines = (t) => t.trim().startsWith(PROMPT.notFound.slice(0, 40));
const repeatedLines = (t) => { const seen = new Map(); for (const l of t.split("\n").map((x) => x.trim().toLowerCase()).filter(Boolean)) seen.set(l, (seen.get(l) || 0) + 1); return [...seen].filter(([, n]) => n > 1).length; };
function judge(text, { p, context }, tokens, stopped) {
  if (stopped) return { outcome: "blocked", why: ["stopped by the guard"] };
  const reply = stripPetNotes(text);
  if (declines(reply)) return { outcome: "declined", why: [] };
  const a = checkAnswer(reply, p.sources, { context }), s = strictCheck(reply, p.sources, { context, capped: tokens >= CAP, library });
  return { outcome: a.ok && s.ok ? "shown" : "blocked", why: [...a.problems, ...s.problems] };
}

const rows = jsonl("v6guard/answers.jsonl").map((r) => {
  const pr = prompts.get(`${r.set}/${r.id}`);
  const before = judge(r.before, pr, r.beforeTokens, null), after = judge(r.after, pr, r.afterTokens, r.stopped);
  const words = (t) => strictCheck(stripPetNotes(t), pr.p.sources, { context: pr.context, library }).unknown;
  const wordsV1 = (t) => strictCheck(stripPetNotes(t), pr.p.sources, { context: pr.context }).unknown;
  return { set: r.set, id: r.id, goose: GOOSE.includes(r.id), changed: r.before !== r.after, before, after,
    beforeSeconds: r.beforeSeconds, afterSeconds: r.afterSeconds, beforeTokens: r.beforeTokens, afterTokens: r.afterTokens, stopped: r.stopped,
    afterUnknown: words(r.after), afterUnknownSent: wordsV1(r.after), beforeRepeated: repeatedLines(r.before), afterRepeated: repeatedLines(r.after),
    beforeText: r.before, afterText: r.after };
});

const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[s.length >> 1] * 10) / 10 : null; };
const mean = (xs) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const timing = (list) => ({ answers: list.length, beforeMedian: med(list.map((r) => r.beforeSeconds)), afterMedian: med(list.map((r) => r.afterSeconds)),
  beforeMean: mean(list.map((r) => r.beforeSeconds)), afterMean: mean(list.map((r) => r.afterSeconds)) });
const tally = (list) => {
  const n = (f) => list.filter(f).length;
  return { prompts: list.length, changed: n((r) => r.changed), shownBefore: n((r) => r.before.outcome === "shown"), shownAfter: n((r) => r.after.outcome === "shown"),
    blockedBefore: n((r) => r.before.outcome === "blocked"), blockedAfter: n((r) => r.after.outcome === "blocked"),
    declinedBefore: n((r) => r.before.outcome === "declined"), declinedAfter: n((r) => r.after.outcome === "declined"),
    stoppedByGuard: n((r) => r.stopped), cappedBefore: n((r) => r.beforeTokens >= CAP), cappedAfter: n((r) => r.afterTokens >= CAP && !r.stopped),
    shownToBlocked: n((r) => r.before.outcome === "shown" && r.after.outcome === "blocked"), blockedToShown: n((r) => r.before.outcome === "blocked" && r.after.outcome === "shown"),
    afterWithWordOutsideLibrary: n((r) => r.afterUnknown.length), afterWithRepeatedLine: n((r) => r.afterRepeated), beforeWithRepeatedLine: n((r) => r.beforeRepeated),
    time: timing(list), timeWhereBlockedBefore: timing(list.filter((r) => r.before.outcome === "blocked")) };
};
const summary = Object.fromEntries(["benchmark", "petTest", "test100", "all"].map((s) => [s, tally(s === "all" ? rows : rows.filter((r) => r.set === s))]));
summary.goose = rows.filter((r) => r.goose).map((r) => ({ id: r.id, after: r.after.outcome, why: r.after.why, wordsOutsideLibrary: r.afterUnknown,
  wordsOutsideSent: r.afterUnknownSent, repeatedLines: r.afterRepeated, stopped: r.stopped, seconds: [r.beforeSeconds, r.afterSeconds] }));
writeFileSync(join(R, "v6guard", "compare.json"), JSON.stringify({ made: new Date().toISOString(), summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1));
