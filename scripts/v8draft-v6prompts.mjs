/* v8-draft sprint (2026-11-28): v6's prompts for the 15 new-100 questions on the review sheet (v6 has no saved answers
   for the new 100), built exactly as the live app builds them (search, evidence.js planAnswer, prompt.js chatMessages;
   no pet, no animal filter: v6 as it runs today). Then, offline on this computer:
     cd ai-server && python answer_prompts.py --model exports/furfriends-rag-v6 --prompts results/v8draft/v6-new100-prompts.jsonl --out results/v8draft/v6-new100-raw.jsonl
     npx vite-node scripts/v8draft-v6prompts.mjs --check   → v6-new100-answers.jsonl: what the owner would see (the AI
                                                              answer if it passes the app's check, else the search answer) */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env, pipeline } from "@huggingface/transformers";
import { EMBED_MODEL, EMBED_OPTIONS, decodeIndex, queryText, search } from "../src/lib/knowledge.js";
import { checkAnswer, planAnswer } from "../src/lib/evidence.js";
import { chatMessages, sourcesFor } from "../src/lib/prompt.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/* --all (2026-11-28, for the four-version report): v6 on all of the locked 100 (test_real_100.jsonl), into
   results/v8draft2/v6-test100-{prompts,raw,answers}.jsonl:
     cd ai-server && python answer_prompts.py --model exports/furfriends-rag-v6 --prompts results/v8draft2/v6-test100-prompts.jsonl --out results/v8draft2/v6-test100-raw.jsonl
     npx vite-node scripts/v8draft-v6prompts.mjs --all --check */
const ALL = process.argv.includes("--all");
const OUT = join(ROOT, "ai-server", "results", ALL ? "v8draft2" : "v8draft");
const F = ALL ? "v6-test100" : "v6-new100";
env.allowRemoteModels = false; env.localModelPath = join(ROOT, "node_modules", "@huggingface", "transformers", ".cache") + "/";
const jsonl = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);
const hash = (s) => [...s].reduce((h, ch) => ((h * 33) ^ ch.charCodeAt(0)) >>> 0, 5381);
const maps = new Map(jsonl(join(ROOT, "ai-server/data/v8draft/groups.jsonl")).map((m) => [m.id, m]));
const questions = new Map(jsonl(join(ROOT, "ai-server/data/a2/test_real_100.jsonl")).map((r) => [r.id, r.text]));
// The same 15 as the review sheet (scripts/v8draft-eval.mjs).
const ids = ALL ? [...questions.keys()] : [...questions.keys()].filter((id) => maps.get(id)?.groups.length).sort((a, b) => hash("review" + a) - hash("review" + b)).slice(0, 15);
const index = decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8")));

if (process.argv.includes("--check")) {
  const raw = new Map(jsonl(join(OUT, `${F}-raw.jsonl`)).map((r) => [r.id, r]));
  const out = [];
  for (const id of ids) {
    const p = jsonl(join(OUT, `${F}-prompts.jsonl`)).find((x) => x.id === id), a = raw.get(id);
    if (!a) continue;
    const check = p.sent.length ? checkAnswer(a.answer, p.sources, { context: questions.get(id) }) : { ok: false };
    out.push({ id, answer: check.ok ? a.answer : `(the app's check replaced the AI answer) ${p.fallback}`, aiAnswer: a.answer, checkOk: check.ok, sent: p.sent });
  }
  writeFileSync(join(OUT, `${F}-answers.jsonl`), out.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`${out.length} v6 answers; ${out.filter((r) => r.checkOk).length} passed the app's check`);
} else {
  const embed = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
  const lines = [];
  for (const id of ids) {
    const messages = [{ role: "user", content: questions.get(id) }];
    const q = queryText(messages);
    const results = search(index, Array.from((await embed(q, EMBED_OPTIONS)).data), q, {});
    const { evidence, fallback } = planAnswer(index, results, q, questions.get(id));
    lines.push({ id, policy: "evidence", messages: chatMessages(messages, null, evidence), sources: sourcesFor(evidence), sent: evidence.map((e) => e.of || e.id), fallback: fallback.reply });
  }
  writeFileSync(join(OUT, `${F}-prompts.jsonl`), lines.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`${lines.length} prompts; ${lines.filter((l) => l.sent.length).length} with passages`);
}
