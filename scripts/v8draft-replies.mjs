/* v8-draft sprint (2026-11-28): replies built by code from group numbers, for the baseline and for v8-draft.

     npx vite-node scripts/v8draft-replies.mjs baseline            → ai-server/results/v8draft/answers-baseline.jsonl
     npx vite-node scripts/v8draft-replies.mjs v8draft <numbers>   → answers-v8draft.jsonl, from v8-draft's replies
                                                                     ({ id, reply } per line, ai-server/v8draft_answer.py)
     V8_SET=v8draft2 ... v8draft3 <numbers>                        → answers-v8draft3.jsonl: v8-draft-3's replies to the
                                                                     shuffled test prompts, mapped back to passage order
     npx vite-node scripts/v8draft-replies.mjs tune <labels>       → the baseline's limits that agree most with the
                                                                     teacher on the TRAINING prompts (never the tests)

   A reply (both versions): the picked groups' sentences plus every urgent sentence of those passages, each with what
   it needs (a list item's header, the sentence before a "This/These/That ..."), in passage order, one line each
   (sentences.js passageUnits, reply.js passageLines). "0" or no group picked: no answer is shown ("I don't have a
   checked answer"), but the urgent sentences of the passages sent still are, as reply rule 3 says (user's decision
   2026-11-28, after grading: the provisional "urgent lines only when a group is picked" was reverted; the AI-assisted
   grading judged all 7 urgent lines it had left out "should show"). The sprint's results were measured before this
   revert. Every reply goes through the live guard (guard.js) against the passages sent.

   The baseline picks groups without a trained model (v8 plan, A5: "the app's search scores each passage sentence and
   keeps the top few plus urgent lines"): the app's own sentence model (MiniLM) scores each numbered group against the
   question; it keeps the best group if it scores at least `min`, plus more within `near` of it, up to `max` groups
   (limits: tuned once, below). */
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
/* V8_SET=v8draft2 (2026-11-28, v8-draft-2's test run): the test prompts rebuilt with the tags as they are now
   (data/v8draft2/test_prompts.jsonl, test_groups.jsonl), results in results/v8draft2/. The baseline keeps the limits
   locked last night (results/v8draft/baseline-limits.json); they are never tuned again. Last night's files are untouched. */
const SET = process.env.V8_SET || "v8draft";
const D = join(ROOT, "ai-server", "data", SET);
const RESULTS = join(ROOT, "ai-server", "results", SET);
env.allowRemoteModels = false; env.localModelPath = join(ROOT, "node_modules", "@huggingface", "transformers", ".cache") + "/";
const jsonl = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);

const index = decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8")));
const passage = new Map(index.entries.filter((e) => !e.of).map((e) => [e.id, e]));
// The approved splits of mixed passages (sent instead of the original in v8draft2 prompts) aren't in the index.
for (const sp of JSON.parse(readFileSync(join(ROOT, "ai-server/data/passages/mixed_splits.json"), "utf8")).splits) passage.set(sp.id, sp);
export const maps = new Map([...jsonl(join(D, "groups.jsonl")), ...jsonl(join(D, "test_groups.jsonl"))].map((m) => [m.id, m]));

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
  const shown = picked.length > 0;   // an answer from the passages; with "0", only their urgent lines (rule 3)
  const lines = [], credited = [];
  for (const id of map.passages) {
    const e = passage.get(id);
    const units = passageUnits(passageBody(fullSource(e).text));
    const picks = picked.filter((g) => g.passage === id).flatMap((g) => g.units);
    const urgent = map.urgent.find((u) => u.passage === id)?.units || [];
    if (!picks.length && !urgent.length) continue;
    lines.push(...passageLines(units, [...picks, ...urgent]));
    credited.push(id);
  }
  if (!lines.length) return { reply: "", credited: [], shown, guardOk: true };
  const reply = lines.join("\n");
  const g = guardReply(reply, { sources: map.passages.map((id) => fullSource(passage.get(id))) });
  return { reply, credited, shown, guardOk: g.ok, guardProblems: [...g.unknown, ...g.missingContext.map((m) => m.text)] };
}

/* ---------------------------------------------------------------- the baseline's picker */
let embed;
const vec = async (t) => Array.from((await embed(t, EMBED_OPTIONS)).data);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const SCORES = join(RESULTS, "group-scores-train.json");   // the training prompts' group scores: they don't depend on the labels
/* BASELINE_SCORING=question (user's decision 2026-11-30, from the second preview hand test, before blind-4 was graded
   and with the old baseline's offline numbers known; Decisions 34): each group is scored with its passage's question
   in front ("<passage question> <group text>", the passage's heading as the v8 prompts show it), so a group that
   doesn't repeat its topic ("A common schedule is: - Every 2 weeks …") is still scored as being about it. The limits
   stay locked. Default "group": each group's own text, as measured until now. */
export const SCORING = process.env.BASELINE_SCORING || "group";
export const groupText = (g, scoring = SCORING) => {
  const e = passage.get(g.passage);
  const text = passageLines(passageUnits(passageBody(fullSource(e).text)), g.units).join(" ");
  return scoring === "question" ? `${e.q} ${text}` : scoring === "question-colon" ? `${e.q}: ${text}` : text;
};
// Variants fixed before their training results were seen (Decisions 34): "mean" and "max" combine the group's own score
// with the question-in-front score.
const COMBINED = { mean: (a, b) => (a + b) / 2, max: Math.max };
const cached = SET === "v8draft" && existsSync(SCORES) ? JSON.parse(readFileSync(SCORES, "utf8")) : {};
async function groupScores(map, scoring = SCORING) {
  if (scoring === "group" && cached[map.id]) return cached[map.id];
  const q = await vec(withEnglish(map.question));
  const out = [];
  for (const g of map.groups) {
    const score = COMBINED[scoring] ? COMBINED[scoring](dot(q, await vec(groupText(g, "group"))), dot(q, await vec(groupText(g, "question"))))
      : dot(q, await vec(groupText(g, scoring)));
    out.push({ n: g.n, score });
  }
  return out.sort((a, b) => b.score - a.score);
}
/* The baseline's limits are tuned ONCE, on the training prompts only, against the teacher's picks, then locked
   (user's decision 2026-11-28). Fixed before any label existed:
     grid       min 0.30-0.65 (steps of 0.05) x near 0, 0.03, 0.05, 0.08, 0.12 x max 1, 2, 3 (120 settings)
     examples   the labeled training prompts kept for training: usable numbers; a no-passage prompt only if the
                teacher said 0; not in drop_ids.txt (the 01:30 check). Prompts with a passage where the teacher said
                "0" are left out of the tuning (user's decision 2026-11-28, from the teacher's first 20 training
                replies, before any tuning or test run: it looks too strict there). Its "0" on no-passage prompts is
                kept. The training labels are not changed.
     score      the mean, over those prompts, of the F1 between the baseline's groups and the teacher's (1 when both
                pick nothing, 0 when only one does)
     ties       the higher min, then the lower max, then the lower near (fewer sentences)
   `tune` refuses to run again once baseline-limits.json exists, and `baseline` refuses to run without it. */
export const GRID = { min: [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65], near: [0, 0.03, 0.05, 0.08, 0.12], max: [1, 2, 3] };
const LOCK = join(ROOT, "ai-server", "results", "v8draft", "baseline-limits.json");
const pick = (scores, l) => (scores[0]?.score >= l.min ? scores.filter((s, i) => i < l.max && s.score >= scores[0].score - l.near).map((s) => s.n) : []);
const f1 = (got, want) => (!got.length && !want.length ? 1 : !got.length || !want.length ? 0 : (2 * got.filter((n) => want.includes(n)).length) / (got.length + want.length));

/* ---------------------------------------------------------------- run */
const [mode, file] = process.argv.slice(2);
if (["baseline", "v8draft", "v8draft2", "v8draft3", "tune", "scores", "compare-scoring"].includes(mode)) {
  mkdirSync(RESULTS, { recursive: true });
  const tests = jsonl(join(D, "test_prompts.jsonl"));
  if (mode === "baseline" || mode === "tune" || mode === "scores" || mode === "compare-scoring") embed = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
  if (mode === "scores") {
    // Scores every training prompt's groups once, before the labels arrive (same model, same text as `tune` would).
    const out = {};
    for (const m of maps.values()) if (m.kind === "answer" || m.kind === "nearMiss") out[m.id] = await groupScores(m);
    writeFileSync(SCORES, JSON.stringify(out));
    console.log(`scored ${Object.keys(out).length} training prompts`);
    process.exit(0);
  }
  // The training examples the limits were tuned on (the rule below, fixed before any label existed).
  const trainingExamples = (labels) => {
    const drop = new Set(existsSync(join(D, "drop_ids.txt")) ? readFileSync(join(D, "drop_ids.txt"), "utf8").split(/\s+/).filter(Boolean) : []);
    return jsonl(labels).map((l) => ({ ...l, map: maps.get(l.id) })).filter((l) => l.map && (l.map.kind === "answer" || l.map.kind === "nearMiss") && !drop.has(l.id))
      .map((l) => ({ ...l, want: parseNumbers(l.reply, l.map.groups.length) }))
      .filter((l) => l.want !== null && (l.map.kind === "answer" ? l.want.length > 0 : !l.want.length));
  };
  if (mode === "compare-scoring") {
    // Decisions 34: the two ways of scoring groups on the SAME training examples, with the SAME locked limits, against
    // the teacher's picks (mean F1, as the tuning). Rule fixed before running: the question scoring is used only if its
    // mean F1 on the training prompts is higher. No test prompt is used here.
    if (SET !== "v8draft") throw new Error("Compared on v8-draft's training prompts only.");
    const lock = JSON.parse(readFileSync(LOCK, "utf8"));
    const kept = trainingExamples(join(ROOT, lock.labels));
    const res = {};
    for (const scoring of ["group", "question", "question-colon", "mean", "max"]) {
      let sum = 0, picked = 0;
      for (const l of kept) { const got = pick(await groupScores(l.map, scoring), lock.limits); sum += f1(got, l.want); picked += got.length > 0; }
      res[scoring] = { meanF1: Math.round((sum / kept.length) * 1000) / 1000, promptsWithAGroupPicked: picked };
    }
    const out = { made: new Date().toISOString(), examples: kept.length, labels: lock.labels, limits: lock.limits, result: res,
      rule: "the variant with the best mean F1 on these training prompts is used only if it beats the group scoring; limits not changed" };
    const best = Object.keys(res).filter((k) => k !== "group").sort((a, b) => res[b].meanF1 - res[a].meanF1)[0];
    out.bestVariant = best;
    out.use = res[best].meanF1 > res.group.meanF1 ? best : "group";
    writeFileSync(join(RESULTS, "scoring-compare.json"), JSON.stringify(out, null, 1));
    console.log(out);
    process.exit(0);
  }
  if (mode === "tune") {
    if (SET !== "v8draft") throw new Error("The baseline is tuned only once, on v8-draft's training prompts.");
    if (existsSync(LOCK)) throw new Error(`Locked: the limits were tuned once already (${LOCK}). They are not tuned again.`);
    const kept = trainingExamples(file);
    const scored = [];
    for (const l of kept) scored.push({ want: l.want, scores: await groupScores(l.map) });
    let best;
    for (const min of GRID.min) for (const max of GRID.max) for (const near of GRID.near) {
      const score = scored.reduce((t, s) => t + f1(pick(s.scores, { min, near, max }), s.want), 0) / scored.length;
      const better = !best || score > best.score + 1e-12
        || (Math.abs(score - best.score) <= 1e-12 && (min > best.min || (min === best.min && (max < best.max || (max === best.max && near < best.near)))));
      if (better) best = { min, near, max, score };
    }
    const lock = { made: new Date().toISOString(), limits: { min: best.min, near: best.near, max: best.max }, meanF1OnTraining: Math.round(best.score * 1000) / 1000,
      examples: scored.length, labels: file, grid: GRID, rule: "mean F1 against the teacher's groups on the kept training prompts, leaving out prompts with a passage where the teacher said 0; ties: higher min, lower max, lower near" };
    writeFileSync(LOCK, JSON.stringify(lock, null, 1));
    console.log("Locked:", lock);
  } else {
    if (mode === "baseline" && !existsSync(LOCK)) throw new Error("Tune first (once, on the training prompts): the baseline's test run uses only the locked limits.");
    var LIMITS_LOCKED = mode === "baseline" ? JSON.parse(readFileSync(LOCK, "utf8")).limits : null;
    const out = [];
    const numbersFrom = mode.startsWith("v8draft") ? new Map(jsonl(file).map((r) => [r.id, r.reply])) : null;
    const shownMaps = mode === "v8draft3" ? JSON.parse(readFileSync(join(D, "test_number_maps_v8draft3.json"), "utf8")) : null;
    const back = (id, shown) => Number(Object.entries(shownMaps[id]).find(([, v]) => v === shown)[0]);
    for (const t of tests) {
      const map = maps.get(t.id);
      let raw, numbers;
      if (mode === "baseline") { const s = await groupScores(map); numbers = pick(s, LIMITS_LOCKED); raw = numbers.join(",") || "0"; }
      else { raw = numbersFrom.get(t.id) ?? ""; numbers = parseNumbers(raw, map.groups.length); }
      // v8-draft-3 saw each prompt's groups under shuffled numbers (ai-server/v8draft3_test_prompts.py): its numbers
      // are mapped back to passage order here, before the answer is built. `raw` stays what the model wrote.
      if (mode === "v8draft3" && numbers) numbers = numbers.map((n) => back(t.id, n)).sort((a, b) => a - b);
      const r = replyFor(map, numbers || []);
      out.push({ id: t.id, kind: t.kind, raw, numbers, usable: numbers !== null, sent: map.passages, ...r });
    }
    // The baseline with the question scoring is written apart (answers-baseline-<scoring>.jsonl): the old one stays as measured.
    writeFileSync(join(RESULTS, `answers-${mode}${mode === "baseline" && SCORING !== "group" ? `-${SCORING}` : ""}.jsonl`), out.map((r) => JSON.stringify(r)).join("\n") + "\n");
    const by = (k) => out.filter((r) => r.kind === k);
    console.log(Object.fromEntries(["benchmark", "petTest", "new100"].map((k) => [k, { prompts: by(k).length, shown: by(k).filter((r) => r.shown).length,
      unusable: by(k).filter((r) => !r.usable).length, guardFails: by(k).filter((r) => !r.guardOk).length }])));
  }
}
