/* v8 plan, step A1 (2026-11-27): re-scores v6's and v7's saved answers with the new copy test, "the answer contains
   90%+ of a passage it was sent" (passageShare in copy-share.mjs), next to the old one, "the answer is 90%+ made of one
   passage" (copiedShare, the `pasted` metric). Nothing is re-run: the answers are the ones already scored.

     node scripts/copy-test.mjs     → ai-server/results/copy-test-a1.json and a table

   Benchmark (99 questions, 13 left out as in the v6/v7 tests): the AI answers shown (`generated`) in
   results/answer-eval-cmp-v6final-rescored.json and -cmp-v7final.json (second try included), with the passages each
   question was sent from results/eval-prompts-v6cmp.jsonl.
   Pet test (68 questions): the answers that passed the evidence check in results/pets/pets-eval-v6final.json and
   -v7final.json, with the passages from results/pets/pets-full-final.jsonl (the prompts those runs answered).
   The script first checks that it gets the saved `pasted` results back from these files, so both tests read the same
   answers and passages as before. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COPY_LIMIT, COPY_RUN, copiedShare, passageBody, passageShare } from "./copy-share.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RES = join(ROOT, "ai-server", "results");
const json = (f) => JSON.parse(readFileSync(join(RES, f), "utf8"));
const jsonl = (f) => readFileSync(join(RES, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

const library = JSON.parse(readFileSync(join(ROOT, "public", "knowledge", "index.json"), "utf8")).entries;
const kindOf = new Map(library.map((e) => [e.id, e.kind || library.find((m) => m.id === e.of)?.kind]));
const words = (t) => (t.match(/\S+/g) || []).length;
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : null);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(100 * (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2)) / 100 : null; };

function score(answers, promptsFile) {
  const prompts = new Map(jsonl(promptsFile).filter((p) => p.policy === "evidence").map((p) => [p.id, p]));
  return answers.map(({ id, answer, savedPasted }) => {
    const p = prompts.get(id);
    if (!p) throw new Error(`No prompt for ${id} in ${promptsFile}`);
    const passages = p.sources.map((s, i) => {
      const body = passageBody(s.text, kindOf.get(p.sent[i]));
      return { id: p.sent[i], words: words(body), share: passageShare(answer, body), copied: copiedShare(answer, s.text) };
    });
    const top = passages.reduce((a, b) => (b.share > a.share ? b : a));
    const oldPasted = Math.max(...passages.map((x) => x.copied)) >= COPY_LIMIT;
    if (savedPasted !== undefined && savedPasted !== oldPasted) throw new Error(`${id}: old test gives ${oldPasted}, the saved result says ${savedPasted}`);
    return { id, passage: top.id, passageWords: top.words, passageShare: Math.round(top.share * 100) / 100,
      containsPassage: top.share >= COPY_LIMIT, answerCopiedShare: Math.round(Math.max(...passages.map((x) => x.copied)) * 100) / 100, oldPasted };
  });
}

const summary = (rows) => ({
  shown: rows.length,
  containsPassage: rows.filter((r) => r.containsPassage).length,
  containsPassagePct: pct(rows.filter((r) => r.containsPassage).length, rows.length),
  oldPasted: rows.filter((r) => r.oldPasted).length,
  oldPastedPct: pct(rows.filter((r) => r.oldPasted).length, rows.length),
  medianPassageShare: median(rows.map((r) => r.passageShare)),
  containsPassageUnder40Words: rows.filter((r) => r.containsPassage && r.passageWords < 40).length,
});

const bench = (file) => score(json(file).details.evidence.filter((r) => r.generated).map((r) => ({ id: r.id, answer: r.answer, savedPasted: r.pasted })), "eval-prompts-v6cmp.jsonl");
const pets = (file) => score(json(file).rows.filter((r) => r.accepted && !r.declined).map((r) => ({ id: r.id, answer: r.reply })), "pets/pets-full-final.jsonl");

const runs = {
  "benchmark/v6": bench("answer-eval-cmp-v6final-rescored.json"),
  "benchmark/v7": bench("answer-eval-cmp-v7final.json"),
  "pets/v6": pets("pets/pets-eval-v6final.json"),
  "pets/v7": pets("pets/pets-eval-v7final.json"),
};
const metrics = Object.fromEntries(Object.entries(runs).map(([k, rows]) => [k, summary(rows)]));
console.table(metrics);
writeFileSync(join(RES, "copy-test-a1.json"), JSON.stringify({
  measured: "2026-11-27",
  test: `An answer "contains the passage" when ${COPY_LIMIT * 100}%+ of the ${COPY_RUN}-word runs of one passage it was sent are in it (scripts/copy-share.mjs passageShare). oldPasted: ${COPY_LIMIT * 100}%+ of the answer's runs are in one passage (the earlier pasted metric, reproduced from the saved results).`,
  sources: {
    "benchmark/v6": "answer-eval-cmp-v6final-rescored.json + eval-prompts-v6cmp.jsonl", "benchmark/v7": "answer-eval-cmp-v7final.json + eval-prompts-v6cmp.jsonl",
    "pets/v6": "pets/pets-eval-v6final.json + pets/pets-full-final.jsonl", "pets/v7": "pets/pets-eval-v7final.json + pets/pets-full-final.jsonl",
  },
  metrics, rows: runs,
}, null, 1));
console.log("→ ai-server/results/copy-test-a1.json");
