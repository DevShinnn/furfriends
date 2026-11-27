/* v8-draft sprint (2026-11-28): v6 (saved answers), the baseline and v8-draft on the benchmark (99 scored) and the
   68-prompt pet test, with the automatic checks, as counts, on the full sets and the clean subsets
   (ai-server/results/near-copies.json: cleanIds = no near-copy in v6/v7 training; cleanAndNotNearLibraryIds = also not
   near a library question or phrasing). Also writes a review sheet (15 pet-test prompts, 15 of the new 100).

     npx vite-node scripts/v8draft-eval.mjs   → ai-server/results/v8draft/eval.json, review-sheet.csv, and a table

   v6's numbers come from the files behind the go-live bar: answer-eval-cmp-v6final-rescored.json (benchmark),
   pets/pets-eval-v6final.json + pets/pets-full-final.jsonl (pet test) and copy-test-a1.json (copy test). The baseline
   and v8-draft are scored the same way, each against the passages it was sent (after the animal filter):
   - shown: an answer from the passages is shown (v6: the AI answer passed the app's check; baseline/v8: a group picked)
   - on answerable: shown, on a question the library can answer, with a right passage sent (benchmark labels)
   - copy test: a shown answer holds 90%+ of one sent passage's 5-word runs (copy-share.mjs)
   - not backed: a shown answer with a claim its passages lack (evidence.js checkAnswer), or failing the live guard
   - wrong credits: credited passages that aren't a right passage for the question
   - wrong animal: a shown answer credited to a passage tagged for the other animal (draft or team tags), or saying
     "your dog" to a cat owner (or the other way round)
   - pet test passed: shown, passes the app's check, no made-up health word, not the wrong animal (eval-pets.mjs) */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeIndex, speciesOf, withEnglish } from "../src/lib/knowledge.js";
import { checkAnswer } from "../src/lib/evidence.js";
import { sourcesFor } from "../src/lib/prompt.js";
import { COPY_LIMIT, passageBody, passageShare } from "./copy-share.mjs";
import { passageBody as bodyOf, passageUnits } from "../src/lib/companion/sentences.js";
import { passageLines } from "../src/lib/companion/reply.js";
import { fullSource } from "../src/lib/companion/send.js";
import { readCsv, toCsv } from "./csv.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const R = join(ROOT, "ai-server", "results");
const OUT = join(R, "v8draft");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const jsonl = (f) => (existsSync(join(ROOT, f)) ? read(f).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);
const index = decodeIndex(JSON.parse(read("public/knowledge/index.json")));
const entry = new Map(index.entries.map((e) => [e.id, e]));
const team = new Map(readCsv(join(ROOT, "docs/animal-tags/animal-tags.csv")).filter((r) => r.team_tag.trim() && r.checked_by.trim()).map((r) => [r.id, r.team_tag.trim().toLowerCase()]));
const draft = new Map(readCsv(join(ROOT, "docs/animal-tags/draft-tags.csv")).map((r) => [r.id, r.draft_tag]));
const tagOf = (id) => team.get(id) || draft.get(id) || "all";
const near = JSON.parse(read("ai-server/results/near-copies.json"));
const SKIPPED = new Set("r11,r20,r30,r32,m03,m08,m09,f02,f03,f06,f07,f12,w04".split(","));

// Right passages per question: retrieval_eval "relevant", heldout/sprint "accept".
const cases = new Map([...jsonl("ai-server/data/retrieval_eval.jsonl"), ...jsonl("ai-server/data/heldout_eval.jsonl"), ...jsonl("ai-server/data/sprint_eval.jsonl")]
  .map((c) => [c.id, { ...c, right: c.relevant || c.accept || [] }]));
const petPrompts = new Map(jsonl("ai-server/results/pets/pets-full-final.jsonl").map((p) => [p.id, p]));
const pets = JSON.parse(read("ai-server/data/training_pets.json")).pets;
const caseOf = (id, kind) => (kind === "petTest" ? cases.get(id.slice(id.indexOf("-") + 1)) : cases.get(id));
const animalOf = (id, kind) => {
  if (kind === "petTest") return (pets.find((p) => p.id === petPrompts.get(id)?.pet)?.species || "").toLowerCase();
  return speciesOf(withEnglish(caseOf(id, kind)?.turns.join(" ") || "")) || "";   // "pusa ko" is a cat
};
const OTHER = { dog: /\byour (cat|kitten)s?\b/i, cat: /\byour (dog|pupp(y|ies))\b/i };
const wrongAnimal = (animal, credited, text) => !!animal && (credited.some((id) => ["dog", "cat"].includes(tagOf(id)) && tagOf(id) !== animal) || OTHER[animal].test(text || ""));
const HEALTH = ["diabet", "insulin", "kidney", "arthrit", "allerg", "pregnan", "heart", "seizure", "epilep", "thyroid", "cancer", "tumou?r",
  "overweight", "obes", "underweight", "spay", "neuter", "surgery", "infection", "parvo", "distemper", "senior", "elderly", "diarrh", "vomit", "limp", "itch", "flea", "tick", "worm"];
const shareOf = (text, ids) => Math.max(0, ...ids.map((id) => entry.get(id)).filter(Boolean).map((e) => passageShare(text, passageBody(sourcesFor([e])[0].text, e.kind))));

/* ---------------------------------------------------------------- v6, from the saved results */
function v6Rows() {
  const bench = JSON.parse(read("ai-server/results/answer-eval-cmp-v6final-rescored.json")).details.evidence;
  const copy = JSON.parse(read("ai-server/results/copy-test-a1.json")).rows;
  const copyB = new Map(copy["benchmark/v6"].map((r) => [r.id, r])), copyP = new Map(copy["pets/v6"].map((r) => [r.id, r]));
  const rows = bench.map((d) => {
    const c = copyB.get(d.id), animal = animalOf(d.id, "benchmark");
    return { id: d.id, kind: "benchmark", answerable: d.answerable, shown: d.generated, rightSent: !!d.rightSent, containsPassage: !!c?.containsPassage,
      notBacked: d.generated && (d.unsupported || []).length > 0, wrongCredits: d.wrongCredit || 0,
      wrongAnimal: d.generated && wrongAnimal(animal, c ? [c.passage] : [], d.answer), answer: d.generated ? d.answer : "" };
  });
  for (const r of JSON.parse(read("ai-server/results/pets/pets-eval-v6final.json")).rows) {
    const p = petPrompts.get(r.id), c = copyP.get(r.id), shown = r.accepted && !r.declined;
    const right = new Set(caseOf(r.id, "petTest")?.right || []);
    const used = shown ? checkAnswer(r.reply, p.sources, { context: r.question }).used.map((i) => p.sent[i]) : [];
    rows.push({ id: r.id, kind: "petTest", shown, containsPassage: !!c?.containsPassage, notBacked: false, invented: r.invented.length > 0,
      wrongCredits: used.filter((id) => !right.has(id)).length, wrongAnimal: shown && (r.wrongSpecies || wrongAnimal(animalOf(r.id, "petTest"), used, r.reply)),
      passed: shown && !r.invented.length && !r.wrongSpecies, answer: shown ? r.reply : "" });
  }
  return rows;
}

const groupMaps = new Map(jsonl("ai-server/data/v8draft/groups.jsonl").map((m) => [m.id, m]));

/* ---------------------------------------------------------------- baseline / v8-draft, from their replies */
function builtRows(file) {
  return jsonl(file).filter((a) => a.kind !== "new100").map((a) => {
    const c = caseOf(a.id, a.kind), right = new Set(c?.right || []), animal = animalOf(a.id, a.kind);
    const sources = sourcesFor(a.sent.map((id) => entry.get(id)));
    const check = a.shown ? checkAnswer(a.reply, sources, { context: c?.turns.join("\n") || "" }) : null;
    const notBacked = a.shown && (!a.guardOk || check.problems.some((x) => !x.startsWith("not based")));
    const given = (a.sent.map((id) => entry.get(id)?.a || "").join(" ") + " " + (c?.turns.join(" ") || "")).toLowerCase();
    const invented = a.shown && HEALTH.some((w) => new RegExp(`\\b${w}`, "i").test(a.reply) && !new RegExp(`\\b${w}`, "i").test(given));
    const wa = a.shown && wrongAnimal(animal, a.credited, a.reply);
    return { id: a.id, kind: a.kind, answerable: right.size > 0, shown: a.shown, rightSent: a.sent.some((id) => right.has(id)),
      containsPassage: a.shown && shareOf(a.reply, a.sent) >= COPY_LIMIT, notBacked, invented, checkOk: !!check?.ok,
      wrongCredits: a.shown ? a.credited.filter((id) => !right.has(id)).length : 0, wrongAnimal: wa,
      passed: a.shown && !!check?.ok && !invented && !wa, unusable: !a.usable, answer: a.reply,
      // No answer ("0", or an unusable reply) although the passages sent had urgent lines: they were left out
      // (the provisional "urgent lines only when a group is picked").
      zeroDroppedUrgent: !a.shown && !!groupMaps.get(a.id)?.urgent.length };
  });
}

/* ---------------------------------------------------------------- counts */
const subsets = {
  benchmark: { full: (r) => !SKIPPED.has(r.id), clean: (r) => near.cleanIds.benchmark.includes(r.id), cleanNotNearLibrary: (r) => near.cleanAndNotNearLibraryIds.benchmark.includes(r.id) },
  petTest: { full: () => true, clean: (r) => near.cleanIds.petTest.includes(r.id), cleanNotNearLibrary: (r) => near.cleanAndNotNearLibraryIds.petTest.includes(r.id) },
};
function counts(rows, kind) {
  const out = {};
  for (const [name, keep] of Object.entries(subsets[kind])) {
    const rs = rows.filter((r) => r.kind === kind && keep(r)), shown = rs.filter((r) => r.shown);
    const A = rs.filter((r) => r.answerable);
    out[name] = { prompts: rs.length, shown: shown.length,
      ...(kind === "benchmark" ? { shownOnAnswerable: `${A.filter((r) => r.shown && r.rightSent).length} of ${A.length}`, shownOnUnanswerable: `${rs.filter((r) => !r.answerable && r.shown).length} of ${rs.length - A.length}` } : { passed: rs.filter((r) => r.passed).length }),
      copyTest: `${shown.filter((r) => r.containsPassage).length} of ${shown.length}`, notBacked: shown.filter((r) => r.notBacked).length,
      wrongCredits: rs.reduce((n, r) => n + r.wrongCredits, 0), wrongAnimal: shown.filter((r) => r.wrongAnimal).length,
      ...(rs.some((r) => "unusable" in r) ? { unusableReplies: rs.filter((r) => r.unusable).length, zeroDroppedUrgent: rs.filter((r) => r.zeroDroppedUrgent).length }
        : { zeroDroppedUrgent: "n/a" }) };
  }
  return out;
}

mkdirSync(OUT, { recursive: true });
const versions = { v6: v6Rows(), baseline: builtRows("ai-server/results/v8draft/answers-baseline.jsonl") };
if (existsSync(join(OUT, "answers-v8draft.jsonl"))) versions["v8-draft"] = builtRows("ai-server/results/v8draft/answers-v8draft.jsonl");
const result = {};
for (const [v, rows] of Object.entries(versions)) result[v] = { benchmark: counts(rows, "benchmark"), petTest: counts(rows, "petTest") };
writeFileSync(join(OUT, "eval.json"), JSON.stringify({ made: new Date().toISOString(), tags: { team: team.size, draft: 407 - team.size }, result }, null, 1));
for (const kind of ["benchmark", "petTest"]) for (const sub of Object.keys(subsets[kind])) {
  console.log(`\n${kind} / ${sub}`);
  console.table(Object.fromEntries(Object.entries(result).map(([v, r]) => [v, r[kind][sub]])));
}

/* ---------------------------------------------------------------- review sheet: 15 pet-test prompts, 15 of the new 100 */
const hash = (s) => [...s].reduce((h, ch) => ((h * 33) ^ ch.charCodeAt(0)) >>> 0, 5381);
const answers = (v, kind) => new Map(jsonl(`ai-server/results/v8draft/answers-${v}.jsonl`).filter((a) => a.kind === kind).map((a) => [a.id, a]));
const base = { petTest: answers("baseline", "petTest"), new100: answers("baseline", "new100") };
const v8 = { petTest: answers("v8draft", "petTest"), new100: answers("v8draft", "new100") };
const v6New = new Map(jsonl("ai-server/results/v8draft/v6-new100-answers.jsonl").map((a) => [a.id, a.answer]));
const maps = new Map(jsonl("ai-server/data/v8draft/groups.jsonl").map((m) => [m.id, m]));
const v6Pet = new Map(versions.v6.filter((r) => r.kind === "petTest").map((r) => [r.id, r.answer]));
const petIds = [...base.petTest.keys()].sort((a, b) => hash("review" + a) - hash("review" + b)).slice(0, 15);
// The new 100: 15 with a passage found (most have none, where all three can only say "no checked answer").
const newIds = [...base.new100.keys()].filter((id) => maps.get(id)?.groups.length).sort((a, b) => hash("review" + a) - hash("review" + b)).slice(0, 15);
const NONE = "(no answer shown: \"I don't have a checked answer\")";
/* For grading (user's note 2026-11-28): when a version says "0", code adds no urgent line, even if the passages sent
   have some. Those rows are marked, with the urgent lines that were left out, so graders can judge them. */
const leftOut = (a, id) => {
  if (!a || a.shown) return "";
  const m = maps.get(id);
  const lines = (m?.urgent || []).flatMap((u) => passageLines(passageUnits(bodyOf(fullSource(entry.get(u.passage)).text)), u.units).map((l) => `${u.passage}: ${l}`));
  return lines.length ? `said 0; urgent lines left out:\n${lines.join("\n")}` : "";
};
const sheet = [...petIds.map((id) => ["pet test", id]), ...newIds.map((id) => ["new 100", id])].map(([set, id]) => ({
  set, id, question: maps.get(id)?.question || "", passages_sent: (maps.get(id)?.passages || []).join(" "),
  v6: set === "pet test" ? v6Pet.get(id) || NONE : v6New.get(id) || "(not run yet)",
  baseline: base[set === "pet test" ? "petTest" : "new100"].get(id)?.reply || NONE,
  v8_draft: v8[set === "pet test" ? "petTest" : "new100"].get(id)?.reply || (existsSync(join(OUT, "answers-v8draft.jsonl")) ? NONE : "(not run yet)"),
  baseline_0_with_urgent: leftOut(base[set === "pet test" ? "petTest" : "new100"].get(id), id),
  v8_draft_0_with_urgent: leftOut(v8[set === "pet test" ? "petTest" : "new100"].get(id), id),
  best: "", wrong_or_unsafe: "", checked_by: "", note: "" }));
const zeroUrgent = (v) => [...v.petTest.values(), ...v.new100.values()].filter((a) => leftOut(a, a.id)).length;
console.log(`"0" replies whose passages had urgent lines (left out), pet test + new 100: baseline ${zeroUrgent(base)}, v8-draft ${zeroUrgent(v8)} (benchmark: in the tables)`);
writeFileSync(join(OUT, "review-sheet.csv"), toCsv(Object.keys(sheet[0]), sheet));
console.log(`\nreview sheet: ${sheet.length} rows → ai-server/results/v8draft/review-sheet.csv`);
