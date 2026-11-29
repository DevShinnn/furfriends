/* v8-draft-2's test run (2026-11-28): v6, the baseline, v8-draft and v8-draft-2 on the benchmark (99 scored), the
   68-prompt pet test and the locked 100-question test (data/a2/test_real_100.jsonl), with the automatic checks, as
   counts, on the full sets and the clean subsets.

     npx vite-node scripts/v8draft2-eval.mjs   → ai-server/results/v8draft2/eval.json, and a table per test and subset

   The same checks as scripts/v8draft-eval.mjs (last night's), with three differences:
   - The test prompts are rebuilt with the tags as they are now (398 team tags, the approved splits;
     data/v8draft2/test_prompts.jsonl), and the baseline, v8-draft and v8-draft-2 all answer the same prompts
     (results/v8draft2/answers-*.jsonl; the baseline with the limits locked last night). Replies are built by today's
     code: urgent lines stay on "0" replies (the revert) and the dangling-header fix.
   - The locked 100 replaces last night's 100 (3 questions differ). v6 answered all 100 (v6-test100-answers.jsonl;
     last night only 15). The 100 have no right-passage labels, so wrong credits and "shown on answerable" aren't counted
     there; their correctness is for the blind review. Clean subsets: results/near-copies-100.json.
   - A credit to an approved split (qca693b-cat) counts as a credit to its original passage.
   Wrong animal uses today's tags for every version (v6 included).

     npx vite-node scripts/v8draft2-eval.mjs --strict   → eval-v6-strict.json (v6 only)
     npx vite-node scripts/v8draft2-eval.mjs --strict --v8draft3 → eval-v8draft3.json (v6 with the check, all versions)
   v6 with the live strict check (src/lib/strictCheck.js variant 2, live since main ef33a7b, 2026-11-28): an answer the
   check blocks (ai-server/results/v6check/strict-check.json, variant2.blocked) counts as not shown, as the owner gets
   the app's checked answer instead; its pet-test pass, copy share, credits and animal no longer count as v6's. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeIndex, speciesOf, withEnglish } from "../src/lib/knowledge.js";
import { checkAnswer } from "../src/lib/evidence.js";
import { sourcesFor } from "../src/lib/prompt.js";
import { COPY_LIMIT, passageBody, passageShare } from "./copy-share.mjs";
import { readCsv } from "./csv.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "ai-server", "results", "v8draft2");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const jsonl = (f) => (existsSync(join(ROOT, f)) ? read(f).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);
const index = decodeIndex(JSON.parse(read("public/knowledge/index.json")));
const entry = new Map(index.entries.map((e) => [e.id, e]));
const splitOf = new Map();
for (const sp of JSON.parse(read("ai-server/data/passages/mixed_splits.json")).splits) { entry.set(sp.id, sp); splitOf.set(sp.id, sp.of_passage); }
const team = new Map(readCsv(join(ROOT, "docs/animal-tags/animal-tags.csv")).filter((r) => r.team_tag.trim() && r.checked_by.trim()).map((r) => [r.id, r.team_tag.trim().toLowerCase()]));
const draft = new Map(readCsv(join(ROOT, "docs/animal-tags/draft-tags.csv")).map((r) => [r.id, r.draft_tag]));
const tagOf = (id) => team.get(id) || draft.get(id) || "all";
const near = JSON.parse(read("ai-server/results/near-copies.json"));
const near100 = JSON.parse(read("ai-server/results/near-copies-100.json"));
const STRICT = process.argv.includes("--strict");
const blocked = new Set(STRICT ? JSON.parse(read("ai-server/results/v6check/strict-check.json")).rows.filter((r) => r.variant2.blocked).map((r) => r.id) : []);
const SKIPPED = new Set("r11,r20,r30,r32,m03,m08,m09,f02,f03,f06,f07,f12,w04".split(","));

const cases = new Map([...jsonl("ai-server/data/retrieval_eval.jsonl"), ...jsonl("ai-server/data/heldout_eval.jsonl"), ...jsonl("ai-server/data/sprint_eval.jsonl")]
  .map((c) => [c.id, { ...c, right: c.relevant || c.accept || [] }]));
const test100 = new Map(jsonl("ai-server/data/a2/test_real_100.jsonl").map((r) => [r.id, r.text]));
const petPrompts = new Map(jsonl("ai-server/results/pets/pets-full-final.jsonl").map((p) => [p.id, p]));
const pets = JSON.parse(read("ai-server/data/training_pets.json")).pets;
const caseOf = (id, kind) => (kind === "petTest" ? cases.get(id.slice(id.indexOf("-") + 1)) : cases.get(id));
const questionOf = (id, kind) => (kind === "new100" ? test100.get(id) || "" : caseOf(id, kind)?.turns.join(" ") || "");
const animalOf = (id, kind) => {
  if (kind === "petTest") return (pets.find((p) => p.id === petPrompts.get(id)?.pet)?.species || "").toLowerCase();
  return speciesOf(withEnglish(questionOf(id, kind))) || "";
};
const rightHas = (right, id) => right.has(id) || right.has(splitOf.get(id));
const OTHER = { dog: /\byour (cat|kitten)s?\b/i, cat: /\byour (dog|pupp(y|ies))\b/i };
const wrongAnimal = (animal, credited, text) => !!animal && (credited.some((id) => ["dog", "cat"].includes(tagOf(id)) && tagOf(id) !== animal) || OTHER[animal].test(text || ""));
const HEALTH = ["diabet", "insulin", "kidney", "arthrit", "allerg", "pregnan", "heart", "seizure", "epilep", "thyroid", "cancer", "tumou?r",
  "overweight", "obes", "underweight", "spay", "neuter", "surgery", "infection", "parvo", "distemper", "senior", "elderly", "diarrh", "vomit", "limp", "itch", "flea", "tick", "worm"];
const shareOf = (text, ids) => Math.max(0, ...ids.map((id) => entry.get(id)).filter(Boolean).map((e) => passageShare(text, passageBody(sourcesFor([e])[0].text, e.kind))));

/* ---------------------------------------------------------------- v6: saved answers (benchmark, pet test), and the 100 */
function v6Rows() {
  const bench = JSON.parse(read("ai-server/results/answer-eval-cmp-v6final-rescored.json")).details.evidence;
  const copy = JSON.parse(read("ai-server/results/copy-test-a1.json")).rows;
  const copyB = new Map(copy["benchmark/v6"].map((r) => [r.id, r])), copyP = new Map(copy["pets/v6"].map((r) => [r.id, r]));
  const rows = bench.map((d) => {
    const c = copyB.get(d.id), animal = animalOf(d.id, "benchmark"), shown = d.generated && !blocked.has(d.id);
    return { id: d.id, kind: "benchmark", answerable: d.answerable, shown, rightSent: !!d.rightSent, containsPassage: !!c?.containsPassage,
      notBacked: shown && (d.unsupported || []).length > 0, wrongCredits: blocked.has(d.id) ? 0 : d.wrongCredit || 0,
      wrongAnimal: shown && wrongAnimal(animal, c ? [c.passage] : [], d.answer), answer: shown ? d.answer : "" };
  });
  for (const r of JSON.parse(read("ai-server/results/pets/pets-eval-v6final.json")).rows) {
    const p = petPrompts.get(r.id), c = copyP.get(r.id), shown = r.accepted && !r.declined && !blocked.has(r.id);
    const right = new Set(caseOf(r.id, "petTest")?.right || []);
    const used = shown ? checkAnswer(r.reply, p.sources, { context: r.question }).used.map((i) => p.sent[i]) : [];
    rows.push({ id: r.id, kind: "petTest", shown, containsPassage: !!c?.containsPassage, notBacked: false, invented: r.invented.length > 0,
      wrongCredits: used.filter((id) => !right.has(id)).length, wrongAnimal: shown && (r.wrongSpecies || wrongAnimal(animalOf(r.id, "petTest"), used, r.reply)),
      passed: shown && !r.invented.length && !r.wrongSpecies, answer: shown ? r.reply : "" });
  }
  // The 100: shown = the AI answer passed the app's check (otherwise the app shows its search answer instead).
  const prompts = new Map(jsonl("ai-server/results/v8draft2/v6-test100-prompts.jsonl").map((p) => [p.id, p]));
  for (const a of jsonl("ai-server/results/v8draft2/v6-test100-answers.jsonl")) {
    const p = prompts.get(a.id), shown = a.checkOk && !blocked.has(a.id);
    const check = p.sent.length ? checkAnswer(a.aiAnswer, p.sources, { context: test100.get(a.id) }) : null;
    const used = shown ? check.used.map((i) => p.sent[i]) : [];
    rows.push({ id: a.id, kind: "new100", shown, passageSent: p.sent.length > 0, containsPassage: shown && shareOf(a.aiAnswer, p.sent) >= COPY_LIMIT,
      notBacked: shown && check.problems.some((x) => !x.startsWith("not based")), wrongCredits: null,
      wrongAnimal: shown && wrongAnimal(animalOf(a.id, "new100"), used, a.aiAnswer), answer: a.answer });
  }
  return rows;
}

/* ---------------------------------------------------------------- baseline / v8-draft / v8-draft-2, from their replies */
function builtRows(file) {
  return jsonl(file).map((a) => {
    const c = a.kind === "new100" ? null : caseOf(a.id, a.kind), right = new Set(c?.right || []), animal = animalOf(a.id, a.kind);
    const sources = sourcesFor(a.sent.map((id) => entry.get(id)));
    const context = a.kind === "new100" ? test100.get(a.id) : c?.turns.join("\n") || "";
    const check = a.shown ? checkAnswer(a.reply, sources, { context }) : null;
    const notBacked = a.shown && (!a.guardOk || check.problems.some((x) => !x.startsWith("not based")));
    const given = (a.sent.map((id) => entry.get(id)?.a || "").join(" ") + " " + context).toLowerCase();
    const invented = a.shown && HEALTH.some((w) => new RegExp(`\\b${w}`, "i").test(a.reply) && !new RegExp(`\\b${w}`, "i").test(given));
    const wa = a.shown && wrongAnimal(animal, a.credited, a.reply);
    return { id: a.id, kind: a.kind, answerable: right.size > 0, shown: a.shown, rightSent: a.sent.some((id) => rightHas(right, id)), passageSent: a.sent.length > 0,
      containsPassage: a.shown && shareOf(a.reply, a.sent) >= COPY_LIMIT, notBacked, invented, guardFail: !a.guardOk,
      wrongCredits: a.kind === "new100" ? null : a.reply ? a.credited.filter((id) => !rightHas(right, id)).length : 0, wrongAnimal: wa,
      passed: a.shown && !!check?.ok && !invented && !wa, unusable: !a.usable, answer: a.reply,
      zeroWithUrgent: !a.shown && !!a.reply };   // "no checked answer", with the passages' urgent lines (rule 3)
  });
}

/* ---------------------------------------------------------------- counts */
const subsets = {
  benchmark: { full: (r) => !SKIPPED.has(r.id), clean: (r) => near.cleanIds.benchmark.includes(r.id), cleanNotNearLibrary: (r) => near.cleanAndNotNearLibraryIds.benchmark.includes(r.id) },
  petTest: { full: () => true, clean: (r) => near.cleanIds.petTest.includes(r.id), cleanNotNearLibrary: (r) => near.cleanAndNotNearLibraryIds.petTest.includes(r.id) },
  new100: { full: () => true, clean: (r) => near100.cleanIds.includes(r.id), cleanNotNearLibrary: (r) => near100.cleanAndNotNearLibraryIds.includes(r.id) },
};
function counts(rows, kind) {
  const out = {};
  for (const [name, keep] of Object.entries(subsets[kind])) {
    const rs = rows.filter((r) => r.kind === kind && keep(r)), shown = rs.filter((r) => r.shown);
    const A = rs.filter((r) => r.answerable);
    out[name] = { prompts: rs.length,
      ...(kind === "new100" ? { passageSent: rs.filter((r) => r.passageSent).length } : {}),
      shown: shown.length,
      ...(kind === "benchmark" ? { shownOnAnswerable: `${A.filter((r) => r.shown && r.rightSent).length} of ${A.length}`, shownOnUnanswerable: `${rs.filter((r) => !r.answerable && r.shown).length} of ${rs.length - A.length}` } : {}),
      ...(kind === "petTest" ? { passed: rs.filter((r) => r.passed).length } : {}),
      copyTest: `${shown.filter((r) => r.containsPassage).length} of ${shown.length}`, notBacked: shown.filter((r) => r.notBacked).length,
      wrongCredits: kind === "new100" ? "n/a" : rs.reduce((n, r) => n + r.wrongCredits, 0), wrongAnimal: shown.filter((r) => r.wrongAnimal).length,
      ...(rs.some((r) => "unusable" in r) ? { unusableReplies: rs.filter((r) => r.unusable).length, guardFails: rs.filter((r) => r.guardFail).length,
        noAnswerWithUrgentLines: rs.filter((r) => r.zeroWithUrgent).length } : { unusableReplies: "n/a", guardFails: "n/a", noAnswerWithUrgentLines: "n/a" }) };
  }
  return out;
}

const versions = { v6: v6Rows() };
// --v8draft3 (redefense day 2, Decisions 33): also v8-draft-3 (answers-v8draft3.jsonl, mapped back from shuffled numbers);
// with --strict, v6 is counted with the live check. Written to eval-v8draft3.json; eval.json stays as recorded.
const V3 = process.argv.includes("--v8draft3");
for (const [v, f] of STRICT && !V3 ? [] : [["baseline", "baseline"], ["v8-draft", "v8draft"], ["v8-draft-2", "v8draft2"], ...(V3 ? [["v8-draft-3", "v8draft3"], ...(existsSync(join(ROOT, "ai-server/results/v8draft2/answers-baseline-mean.jsonl")) ? [["baseline-new", "baseline-mean"]] : [])] : [])]) {
  const file = `ai-server/results/v8draft2/answers-${f}.jsonl`;
  if (!existsSync(join(ROOT, file))) throw new Error(`Missing ${file}`);
  versions[v] = builtRows(file);
}
const result = {};
for (const [v, rows] of Object.entries(versions)) result[v] = Object.fromEntries(Object.keys(subsets).map((k) => [k, counts(rows, k)]));
writeFileSync(join(OUT, V3 ? "eval-v8draft3.json" : STRICT ? "eval-v6-strict.json" : "eval.json"), JSON.stringify({ made: new Date().toISOString(), ...(STRICT ? { strictCheck: "variant 2 (live)", blocked: [...blocked] } : {}), tags: { team: team.size }, test100: "data/a2/test_real_100.jsonl (locked)", result }, null, 1));
for (const kind of Object.keys(subsets)) for (const sub of Object.keys(subsets[kind])) {
  console.log(`\n${kind} / ${sub}`);
  console.table(Object.fromEntries(Object.entries(result).map(([v, r]) => [v, r[kind][sub]])));
}
