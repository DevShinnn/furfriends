/* v8-draft sprint (2026-11-28): replies built by code from group numbers, for the baseline and for v8-draft.

     npx vite-node scripts/v8draft-replies.mjs baseline            → ai-server/results/v8draft/answers-baseline.jsonl
     npx vite-node scripts/v8draft-replies.mjs v8draft <numbers>   → answers-v8draft.jsonl, from v8-draft's replies
                                                                     ({ id, reply } per line, ai-server/v8draft_answer.py)
     npx vite-node scripts/v8draft-replies.mjs tune <labels>       → the baseline's limits that agree most with the
                                                                     teacher on the TRAINING prompts (never the tests)

   A reply (both versions): the picked groups' sentences plus every urgent sentence of those passages, each with what
   it needs (a list item's header, the sentence before a "This/These/That ..."), in passage order, one line each
   (sentences.js passageUnits, reply.js passageLines). "0" or no group picked: no answer is shown ("I don't have a
   checked answer"), and no urgent line is added either, since the passages found don't answer the question. Every
   reply goes through the live guard (guard.js) against the passages sent.

   The baseline picks groups without a trained model (v8 plan, A5: "the app's search scores each passage sentence and
   keeps the top few plus urgent lines"): the app's own sentence model (MiniLM) scores each numbered group against the
   question; it keeps the best group if it scores at least MIN, plus up to 2 more within NEAR of it. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env, pipeline } from "@huggingface/transformers";
import { EMBED_MODEL, EMBED_OPTIONS, decodeIndex, withEnglish } from "../src/lib/knowledge.js";
import { passageBody, passageUnits } from "../src/lib/companion/sentences.js";
import { passageLines } from "../src/lib/companion/reply.js";
import { fullSource } from "../src/lib/companion/send.js";
import { guardReply } from "../src/lib/companion/guard.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const D = join(ROOT, "ai-server", "data", "v8draft");
const RESULTS = join(ROOT, "ai-server", "results", "v8draft");
env.allowRemoteModels = false; env.localModelPath = join(ROOT, "node_modules", "@huggingface", "transformers", ".cache") + "/";
const jsonl = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);

const index = decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8")));
const passage = new Map(index.entries.filter((e) => !e.of).map((e) => [e.id, e]));
export const maps = new Map(jsonl(join(D, "groups.jsonl")).map((m) => [m.id, m]));

/* "2,5" → [2, 5]; "0" → []; anything else (no numbers, a number that isn't a group) → null. */
export function parseNumbers(reply, nGroups) {
  const nums = [...String(reply).matchAll(/\d+/g)].map((m) => Number(m[0]));
  if (nums.length === 1 && nums[0] === 0) return [];
  if (!nums.length || nums.some((n) => n < 1 || n > nGroups)) return null;
  return [...new Set(nums)].sort((a, b) => a - b);
}

/* The reply for the picked group numbers of one prompt. */
export function replyFor(map, numbers) {
  const picked = map.groups.filter((g) => numbers.includes(g.n));
  if (!picked.length) return { reply: "", credited: [], shown: false, guardOk: true };
  const lines = [], credited = [];
  for (const id of map.passages) {
    const e = passage.get(id);
    const units = passageUnits(passageBody(fullSource(e).text));
    const picks = picked.filter((g) => g.passage === id).flatMap((g) => g.units);
    const urgent = map.urgent.find((u) => u.passage === id)?.units || [];
    if (!picks.length && !urgent.length) continue;
    // Urgent lines come with a passage only when something from the passages was picked (rule 3).
    lines.push(...passageLines(units, [...picks, ...urgent]));
    credited.push(id);
  }
  const reply = lines.join("\n");
  const g = guardReply(reply, { sources: map.passages.map((id) => fullSource(passage.get(id))) });
  return { reply, credited, shown: true, guardOk: g.ok, guardProblems: [...g.unknown, ...g.missingContext.map((m) => m.text)] };
}

/* ---------------------------------------------------------------- the baseline's picker */
let embed;
const vec = async (t) => Array.from((await embed(t, EMBED_OPTIONS)).data);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
async function groupScores(map) {
  const q = await vec(withEnglish(map.question));
  const out = [];
  for (const g of map.groups) {
    const units = passageUnits(passageBody(fullSource(passage.get(g.passage)).text));
    out.push({ n: g.n, score: dot(q, await vec(passageLines(units, g.units).join(" "))) });
  }
  return out.sort((a, b) => b.score - a.score);
}
export const LIMITS = { min: 0.45, near: 0.08, max: 3 };
const pick = (scores, l = LIMITS) => (scores[0]?.score >= l.min ? scores.filter((s, i) => i < l.max && s.score >= scores[0].score - l.near).map((s) => s.n) : []);

/* ---------------------------------------------------------------- run */
const [mode, file] = process.argv.slice(2);
if (["baseline", "v8draft", "tune"].includes(mode)) {
  mkdirSync(RESULTS, { recursive: true });
  const tests = jsonl(join(D, "test_prompts.jsonl"));
  if (mode === "baseline" || mode === "tune") embed = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
  if (mode === "tune") {
    // Agreement with the teacher on the training prompts: exact match of the picked set, and "0" agreement.
    const labels = jsonl(file).filter((l) => l.numbers);
    const scored = [];
    for (const l of labels.slice(0, 600)) scored.push({ want: l.numbers.filter((n) => n), scores: await groupScores(maps.get(l.id)) });
    let best;
    for (const min of [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6]) for (const near of [0, 0.03, 0.05, 0.08, 0.12]) for (const max of [1, 2, 3]) {
      const l = { min, near, max };
      let exact = 0, overlap = 0;
      for (const s of scored) {
        const got = pick(s.scores, l);
        if (got.join() === s.want.join()) exact++;
        if ((!got.length && !s.want.length) || got.some((n) => s.want.includes(n))) overlap++;
      }
      if (!best || exact + overlap > best.exact + best.overlap) best = { ...l, exact, overlap, of: scored.length };
    }
    console.log("best limits on the training prompts:", best);
  } else {
    const out = [];
    const numbersFrom = mode === "v8draft" ? new Map(jsonl(file).map((r) => [r.id, r.reply])) : null;
    for (const t of tests) {
      const map = maps.get(t.id);
      let raw, numbers;
      if (mode === "baseline") { const s = await groupScores(map); numbers = pick(s); raw = numbers.join(",") || "0"; }
      else { raw = numbersFrom.get(t.id) ?? ""; numbers = parseNumbers(raw, map.groups.length); }
      const r = replyFor(map, numbers || []);
      out.push({ id: t.id, kind: t.kind, raw, numbers, usable: numbers !== null, sent: map.passages, ...r });
    }
    writeFileSync(join(RESULTS, `answers-${mode}.jsonl`), out.map((r) => JSON.stringify(r)).join("\n") + "\n");
    const by = (k) => out.filter((r) => r.kind === k);
    console.log(Object.fromEntries(["benchmark", "petTest", "new100"].map((k) => [k, { prompts: by(k).length, shown: by(k).filter((r) => r.shown).length,
      unusable: by(k).filter((r) => !r.usable).length, guardFails: by(k).filter((r) => !r.guardOk).length }])));
  }
}
