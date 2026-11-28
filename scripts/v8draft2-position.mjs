/* v8-draft-2's "1,2,3,4" habit (2026-11-28): is it the position of the groups?

     npx vite-node scripts/v8draft2-position.mjs   → ai-server/results/v8draft2/position-1234.json, and counts

   Groups are numbered in passage order: the passages in search order (the top passage first), and within a passage in
   its own sentence order (v8draft-prompts.mjs groupsFor). So "1,2,3,4" is the first four groups of the top passage,
   unless it has fewer than four. For the test prompts where v8-draft-2 replied exactly "1,2,3,4", this counts:
   - where groups 1 to 4 sit: all in the top passage, and whether that passage has exactly 4 groups (so "1,2,3,4" is the
     whole passage) or more (so it is the opening of a longer one);
   - how the app's sentence model (MiniLM, the baseline's scorer) ranks groups 1 to 4 among all groups of the prompt;
   - what the baseline and v8-draft picked on the same prompts;
   and, on the training labels, how often the teacher's picks are the first k groups (1; 1,2; 1,2,3; 1,2,3,4) against
   how often v8-draft-2's test replies are. The teacher was not run on the test prompts here (it needs Colab's GPU):
   ai-server/colab/teacher_check_1234.ipynb asks it about these prompts. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env, pipeline } from "@huggingface/transformers";
import { EMBED_MODEL, EMBED_OPTIONS, decodeIndex, withEnglish } from "../src/lib/knowledge.js";
import { passageBody, passageUnits } from "../src/lib/companion/sentences.js";
import { passageLines } from "../src/lib/companion/reply.js";
import { fullSource } from "../src/lib/companion/send.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
env.allowRemoteModels = false; env.localModelPath = join(ROOT, "node_modules", "@huggingface", "transformers", ".cache") + "/";
const jsonl = (f) => readFileSync(join(ROOT, f), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const index = decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8")));
const passage = new Map(index.entries.filter((e) => !e.of).map((e) => [e.id, e]));
for (const sp of JSON.parse(readFileSync(join(ROOT, "ai-server/data/passages/mixed_splits.json"), "utf8")).splits) passage.set(sp.id, sp);
const maps = new Map(jsonl("ai-server/data/v8draft2/test_groups.jsonl").map((m) => [m.id, m]));
const answers = (f) => new Map(jsonl(`ai-server/results/v8draft2/answers-${f}.jsonl`).map((a) => [a.id, a]));
const v82 = answers("v8draft2"), v8 = answers("v8draft"), base = answers("baseline");
const MIN = JSON.parse(readFileSync(join(ROOT, "ai-server/results/v8draft/baseline-limits.json"), "utf8")).limits.min;

const embed = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
const vec = async (t) => Array.from((await embed(t, EMBED_OPTIONS)).data);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
async function scores(m) {   // as v8draft-replies.mjs groupScores
  const q = await vec(withEnglish(m.question));
  const out = [];
  for (const g of m.groups) {
    const units = passageUnits(passageBody(fullSource(passage.get(g.passage)).text));
    out.push({ n: g.n, score: dot(q, await vec(passageLines(units, g.units).join(" "))) });
  }
  return out;
}

const isPrefix = (nums) => nums.length > 0 && nums.every((n, i) => n === i + 1);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rows = [];
for (const [id, a] of v82) {
  if (a.raw.trim() !== "1,2,3,4") continue;
  const m = maps.get(id), top = m.passages[0];
  const topGroups = m.groups.filter((g) => g.passage === top).length;
  const s = await scores(m), ranked = [...s].sort((x, y) => y.score - x.score).map((x) => x.n);
  const rankOf = (n) => ranked.indexOf(n) + 1;
  rows.push({ id, kind: a.kind, question: m.question, groups: m.groups.length, passages: m.passages.length, topPassageGroups: topGroups,
    oneToFourAllInTopPassage: [1, 2, 3, 4].every((n) => m.groups.find((g) => g.n === n)?.passage === top),
    minilmRankOf1to4: [1, 2, 3, 4].map(rankOf), minilmTop4: ranked.slice(0, 4).sort((x, y) => x - y),
    in1to4AmongMinilmTop4: ranked.slice(0, 4).filter((n) => n <= 4).length, bestScore: Math.round(Math.max(...s.map((x) => x.score)) * 1000) / 1000,
    baseline: base.get(id)?.numbers || [], v8draft: v8.get(id)?.numbers || [] });
}
const n = rows.length, count = (f) => rows.filter(f).length;
const labels = jsonl("ai-server/data/v8draft2/labels_v4.jsonl").filter((l) => l.by === "teacher" && l.numbers);
const testShown = [...v82.values()].filter((a) => a.numbers?.length);
const prefixShare = (list) => Object.fromEntries([1, 2, 3, 4].map((k) => [`first ${k}`, list.filter((x) => x.length === k && isPrefix(x)).length]));
const summary = {
  numbering: "passage order: passages in search order (top passage first), groups in each passage's sentence order; not by score",
  prompts: n, byTest: Object.fromEntries(["benchmark", "petTest", "new100"].map((k) => [k, count((r) => r.kind === k)])),
  oneToFourAllInTopPassage: count((r) => r.oneToFourAllInTopPassage),
  topPassageHasExactly4Groups: count((r) => r.topPassageGroups === 4), topPassageHasMoreThan4: count((r) => r.topPassageGroups > 4),
  topPassageHasFewerThan4: count((r) => r.topPassageGroups < 4),
  groupsPerPrompt: { median: rows.map((r) => r.groups).sort((a, b) => a - b)[n >> 1], fiveOrMore: count((r) => r.groups >= 5) },
  minilmTop4IsExactly1to4: count((r) => r.in1to4AmongMinilmTop4 === 4), minilmTop4HasAtMost2Of1to4: count((r) => r.in1to4AmongMinilmTop4 <= 2),
  minilmBestGroupIn1to4: count((r) => r.minilmRankOf1to4.includes(1)),
  bestScoreUnderMin: count((r) => r.bestScore < MIN),
  baselinePicked: { same: count((r) => same(r.baseline, [1, 2, 3, 4])), allWithin1to4: count((r) => r.baseline.length && r.baseline.every((x) => x <= 4)),
    someOutside1to4: count((r) => r.baseline.some((x) => x > 4)), nothing: count((r) => !r.baseline.length) },
  v8draftPicked: { same: count((r) => same(r.v8draft, [1, 2, 3, 4])), allWithin1to4: count((r) => r.v8draft.length && r.v8draft.every((x) => x <= 4)),
    someOutside1to4: count((r) => r.v8draft.some((x) => x > 4)), nothing: count((r) => !r.v8draft.length) },
  teacherTrainingLabels: { picks: labels.length, ...prefixShare(labels.map((l) => l.numbers)), anyPrefix: labels.filter((l) => isPrefix(l.numbers)).length,
    includeGroup1: labels.filter((l) => l.numbers.includes(1)).length },
  v8draft2TestReplies: { shown: testShown.length, ...prefixShare(testShown.map((a) => a.numbers)), anyPrefix: testShown.filter((a) => isPrefix(a.numbers)).length,
    includeGroup1: testShown.filter((a) => a.numbers.includes(1)).length },
};
writeFileSync(join(ROOT, "ai-server/results/v8draft2/position-1234.json"), JSON.stringify({ made: new Date().toISOString(), summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1));
