/* Does the app's baseline (src/lib/companion/baseline.js) give the same replies as the offline baseline that was
   measured (Decisions 22)? And how long does it take per answer?

     npx vite-node scripts/baseline-app-check.mjs <dir>
       <dir> holds the offline run's files (on v8-a5-groundwork): test_groups.jsonl, answers-baseline.jsonl (from
       ai-server/data/v8draft2/ and ai-server/results/v8draft2/) and mixed_splits.json (ai-server/data/passages/).

   For each of the 280 test prompts it gives the app's module the same passages the offline run had, and compares:
   the numbered groups, the picked numbers and the reply. Passages changed since by the A3 text edits
   (ai-server/data/passages/text_edits.csv) are expected to differ and are counted apart. The sentence model runs from
   this computer's cache (no download). Time: the scoring (question and groups) and reply per prompt, on this CPU. */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env, pipeline } from "@huggingface/transformers";
import { EMBED_MODEL, EMBED_OPTIONS, decodeIndex, withEnglish } from "../src/lib/knowledge.js";
import { baselineAnswer, groupsFor } from "../src/lib/companion/baseline.js";
import { readCsv } from "./csv.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.argv[2];
if (!dir) throw new Error("Give the folder with the offline run's files.");
env.allowRemoteModels = false;
env.localModelPath = join(ROOT, "node_modules", "@huggingface", "transformers", ".cache") + "/";
const jsonl = (f) => readFileSync(join(dir, f), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

const index = decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8")));
const passage = new Map(index.entries.filter((e) => !e.of).map((e) => [e.id, e]));
for (const sp of JSON.parse(readFileSync(join(dir, "mixed_splits.json"), "utf8")).splits) passage.set(sp.id, sp);
const edited = new Set(readCsv(join(ROOT, "ai-server/data/passages/text_edits.csv")).flatMap((r) => r.passage_ids.split(";").map((x) => x.trim().split("-")[0])));
const offline = new Map(jsonl("answers-baseline.jsonl").map((a) => [a.id, a]));

const extractor = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
const embed = async (t) => Array.from((await extractor(t, EMBED_OPTIONS)).data);
await embed("warm up");

const out = { prompts: 0, sameGroups: 0, sameNumbers: 0, sameReply: 0, sameShown: 0, differ: [], differEdited: [], ms: [] };
for (const m of jsonl("test_groups.jsonl")) {
  if (!m.passages.length) continue;
  out.prompts++;
  const entries = m.passages.map((id) => passage.get(id));
  const g = groupsFor(entries);
  const sameGroups = JSON.stringify(g.groups.map(({ n, passage: p, units }) => ({ n, passage: p, units }))) === JSON.stringify(m.groups);
  const t0 = performance.now();
  const b = await baselineAnswer({ question: withEnglish(m.question), entries, embed });
  out.ms.push(performance.now() - t0);
  const off = offline.get(m.id);
  const offNumbers = off.numbers || [];
  const sameNumbers = JSON.stringify([...b.numbers].sort((x, y) => x - y)) === JSON.stringify([...offNumbers].sort((x, y) => x - y));
  const sameReply = b.reply === off.reply;
  out.sameGroups += sameGroups; out.sameNumbers += sameNumbers; out.sameReply += sameReply; out.sameShown += b.shown === off.shown;
  if (!sameGroups || !sameNumbers || !sameReply) {
    const row = { id: m.id, kind: m.kind, sameGroups, sameNumbers, sameReply, app: b.numbers.join(","), offline: offNumbers.join(","),
      top: b.scores.slice(0, 2).map((s) => `${s.n}:${s.score.toFixed(3)}`).join(" ") };
    (m.passages.some((id) => edited.has(id.split("-")[0])) ? out.differEdited : out.differ).push(row);
  }
}
const ms = out.ms.sort((a, b) => a - b);
console.log(JSON.stringify({ prompts: out.prompts, sameGroups: out.sameGroups, sameNumbers: out.sameNumbers, sameReply: out.sameReply, sameShown: out.sameShown,
  differOnEditedPassages: out.differEdited.length, differOtherwise: out.differ.length,
  msPerAnswer: { median: Math.round(ms[ms.length >> 1]), p90: Math.round(ms[Math.floor(ms.length * 0.9)]), max: Math.round(ms.at(-1)) } }, null, 1));
for (const r of out.differ) console.log("DIFFER", JSON.stringify(r));
for (const r of out.differEdited) console.log("EDITED", JSON.stringify(r));
