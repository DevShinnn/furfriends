/* v8-draft sprint (2026-11-28): the prompts for the teacher (Qwen2.5-7B-Instruct) and for v8-draft.

     npx vite-node scripts/v8draft-prompts.mjs
       → ai-server/data/v8draft/train_prompts.jsonl   ~1,500 A2 pool questions (never a test question), each with a
                                                       simulated pet; the colab notebook labels them
         ai-server/data/v8draft/test_prompts.jsonl    the 112 benchmark questions (99 scored), the 68 pet-test prompts
                                                       and the new 100 real questions, for v8-draft's test run
         ai-server/data/v8draft/groups.jsonl          for every prompt: which passage sentences each number stands for,
                                                       and the urgent lines code adds (kept here, not sent to Colab)

   How a prompt is made, the app's way:
   - Search: the app's own search (knowledge.js search, evidence.js planAnswer), with the pet's name searched as its
     animal (petAnswers.js petAsSpecies). Animal filter: only passages tagged for the pet's animal or "all". Tags: a
     teammate's team_tag in docs/animal-tags/animal-tags.csv where there is one, otherwise the draft tag in
     draft-tags.csv. "other" passages and the 5 mixed passages are left out (their splits aren't approved).
   - Sentence groups: each passage's sentences (sentences.js passageUnits), grouped so that reply rule 10's context stays
     together (a list item with its header, a "This/These/That" sentence with the one before it). Only the sentences
     within the first 160 words are numbered (send.js modelSource). Urgent sentences (send.js isUrgent) are never
     numbered: code adds them, with their context, to every reply built from that passage.
   - About 10% are questions the evidence check finds no passage for: they get the closest passages anyway, and the
     expected answer is "0" (the teacher must agree, or the example is dropped).
   The reply is built by code from the numbers (scripts/v8draft-replies.mjs). */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env, pipeline } from "@huggingface/transformers";
import { EMBED_MODEL, EMBED_OPTIONS, decodeIndex, queryText, search, speciesOf, withEnglish } from "../src/lib/knowledge.js";
import { planAnswer } from "../src/lib/evidence.js";
import { petAsSpecies } from "../src/lib/petAnswers.js";
import { SOURCE_WORDS } from "../src/lib/prompt.js";
import { passageBody, passageUnits } from "../src/lib/companion/sentences.js";
import { passageLines } from "../src/lib/companion/reply.js";
import { fullSource, isUrgent } from "../src/lib/companion/send.js";
import { profileLines } from "../src/lib/companion/profile.js";
import { readCsv } from "./csv.mjs";
import { asOfToday } from "./simPets.mjs";
import { namesOtherAnimal } from "./v8draft-animals.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/* --v8draft2 --tests-only (2026-11-28, for v8-draft-2's test run): the test prompts (benchmark, pet test, the locked
   100) with the same tags and splits, into ai-server/data/v8draft2/test_prompts.jsonl and test_groups.jsonl; the
   training files are not touched.
   --v8draft2 (v8 plan Decisions 20, 2026-11-28): the training prompts for v8-draft-2, rebuilt with the tags as they are
   now (71 team tags, draft tags otherwise) into ai-server/data/v8draft2/. Training prompts only: the test prompts and
   v8-draft's own files are never touched. Also, only in this mode:
   - a mixed passage whose two splits are both approved (qca693b, qf65362) is sent as the split for the pet's animal;
     the other 3 mixed passages stay out;
   - a question that names only the other animal, by word or breed (v8draft-animals.mjs, the 01:30 check), is skipped
     while sampling, so the 1,500 need no drop list for it;
   - each prompt gets the baseline's score (MiniLM, the best group against the question, as v8draft-replies.mjs) and
     `search_answer`: a prompt with a passage whose best group scores at least the baseline's locked min (0.45). */
const V8DRAFT2 = process.argv.includes("--v8draft2");
const OUT = join(ROOT, "ai-server", "data", V8DRAFT2 ? "v8draft2" : "v8draft");
const TODAY = "2026-11-28";
const N_ANSWER = 1350, N_NEAR = 150, POOL = 20000;
env.allowRemoteModels = false; env.localModelPath = join(ROOT, "node_modules", "@huggingface", "transformers", ".cache") + "/";
const jsonl = (f) => readFileSync(join(ROOT, f), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

/* ---------------------------------------------------------------- tags */
const team = new Map(readCsv(join(ROOT, "docs/animal-tags/animal-tags.csv")).filter((r) => r.team_tag.trim() && r.checked_by.trim()).map((r) => [r.id, r.team_tag.trim().toLowerCase()]));
const draft = new Map(readCsv(join(ROOT, "docs/animal-tags/draft-tags.csv")).map((r) => [r.id, r.draft_tag]));
const MIXED = new Set(["q0c19b6", "q95d19a", "qca693b", "qa9bf28", "qf65362"]);
export const tagOf = (id) => team.get(id) || draft.get(id) || "all";
const SPLITS = JSON.parse(readFileSync(join(ROOT, "ai-server/data/passages/mixed_splits.json"), "utf8")).splits;
const splitFor = new Map();   // original id → { dog, cat }, only when both splits are approved (team_tag = its animal)
for (const id of MIXED) {
  const two = SPLITS.filter((s) => s.of_passage === id && team.get(s.id) === s.sp);
  if (V8DRAFT2 && two.length === 2) splitFor.set(id, Object.fromEntries(two.map((s) => [s.sp, s])));
}
const asSplit = (e, species) => (splitFor.has(e.of || e.id) ? splitFor.get(e.of || e.id)[species] : e);
const allowed = (e, species) => {
  const id = e.of || e.id;
  if (MIXED.has(id)) return splitFor.has(id) && (species === "dog" || species === "cat");
  const tag = tagOf(id);
  if (tag === "other") return false;
  return !species || tag === "all" || tag === species;
};

/* ---------------------------------------------------------------- pets (simulated; no pet-test name) */
const w = (date, kg) => ({ date, kg });
export const PETS = [
  { id: "sim8-bantay", name: "Tagpi", species: "Dog", breed: "Aspin", gender: "Male", ageYears: 3, ageMonths: 0, weights: [w("2026-10-20", 14.2)], medical: [] },
  { id: "sim8-maxi", name: "Maxi", species: "Dog", breed: "Shih Tzu", gender: "Female", ageYears: 7, ageMonths: 0, weights: [w("2026-09-02", 6.4)], medical: [{ type: "Surgery", title: "Spay" }] },
  { id: "sim8-dodong", name: "Dodong", species: "Dog", breed: "Labrador Retriever", gender: "Male", ageYears: 0, ageMonths: 5, weights: [w("2026-11-15", 11.0)], medical: [] },
  { id: "sim8-lolo", name: "Lolo", species: "Dog", breed: "Mixed", gender: "Male", ageYears: 11, ageMonths: 0, weights: [], medical: [] },
  { id: "sim8-ming", name: "Ming", species: "Cat", breed: "Puspin", gender: "Female", ageYears: 2, ageMonths: 0, weights: [w("2026-11-01", 3.6)], medical: [] },
  { id: "sim8-kitkat", name: "Kitkat", species: "Cat", breed: "Persian", gender: "Female", ageYears: 0, ageMonths: 3, weights: [w("2026-11-20", 1.1)], medical: [] },
  { id: "sim8-tom", name: "Tom", species: "Cat", breed: "Siamese", gender: "Male", ageYears: 9, ageMonths: 0, weights: [w("2025-12-10", 5.0)], medical: [{ type: "Surgery", title: "Neuter (kapon)" }] },
  { id: "sim8-sopas", name: "Sopas", species: "Cat", breed: "", gender: "", ageYears: 0, ageMonths: 0, weights: [], medical: [] },
];
const hash = (s) => [...s].reduce((h, c) => ((h * 33) ^ c.charCodeAt(0)) >>> 0, 5381);
const petFor = (text, seed) => {
  const sp = speciesOf(withEnglish(text));
  const choices = PETS.filter((p) => !sp || p.species.toLowerCase() === sp);
  return choices[hash(seed) % choices.length];
};

/* ---------------------------------------------------------------- groups */
const words = (t) => (t.match(/\S+/g) || []).length;
/* The numbered groups and the urgent lines of the passages sent. groups: [{ n, passage, units }]; urgent: [{ passage, units }]. */
export function groupsFor(entries) {
  const groups = [], urgent = [], blocks = [];
  for (const e of entries) {
    const id = e.of || e.id;
    const src = fullSource(e);
    const body = passageBody(src.text);
    const units = passageUnits(body);
    // Within the first 160 words (the "Q:" line counts), as modelSource; first-aid guides are never cut.
    let n = words(src.text) - words(body), keep = new Set();
    for (const u of units) { if (e.kind !== "guide" && keep.size && n + words(u.text) > SOURCE_WORDS) break; n += words(u.text); keep.add(u.i); }
    const urg = units.filter((u) => isUrgent(u.text)).map((u) => u.i);
    if (urg.length) urgent.push({ passage: id, units: urg });
    // Rule 10's context together: connected by `needs`.
    const root = units.map((u) => u.i);
    const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
    for (const u of units) for (const j of u.needs) root[find(u.i)] = find(j);
    const comps = new Map();
    for (const u of units) if (keep.has(u.i) && !urg.includes(u.i)) comps.set(find(u.i), [...(comps.get(find(u.i)) || []), u.i]);
    const lines = [];
    for (const members of comps.values()) {
      // A group left with only a header (its items were all urgent) has nothing to pick.
      if (members.every((i) => units.some((u) => u.needs.includes(i)) && /:$/.test(units[i].text)) && members.length === 1) continue;
      const g = { n: groups.length + 1, passage: id, units: members };
      groups.push(g);
      lines.push(`[${g.n}] ${passageLines(units, members).join("\n")}`);
    }
    if (lines.length) blocks.push(`From "${e.q}":\n${lines.join("\n")}`);
  }
  return { groups, urgent, text: blocks.join("\n\n") };
}

export const SYSTEM = "You choose sentences for a pet health companion. You get the owner's question, their pet, and numbered "
  + "groups of sentences from a checked pet health library. Reply with the numbers of the groups that answer the question "
  + "for this pet, separated by commas, for example: 2,5. Choose only groups that answer what was asked, as few as give a "
  + "full answer. If no group answers the question, reply 0. Reply with numbers only.";
export function promptFor({ question, earlier = [], pet, block }) {
  const petLine = pet ? `Pet: ${profileLines(pet, { today: TODAY }).join(" ")}` : "Pet: none selected (a question about pets in general).";
  const before = earlier.length ? `Earlier messages: ${earlier.map((t) => JSON.stringify(t)).join(" ")}\n` : "";
  return `${petLine}\n${before}Question: ${question}\n\nNumbered groups from the checked library:\n${block || "(none)"}\n\nWhich numbers answer the question? Reply with the numbers only, like 1,3. If none answers it, reply 0.`;
}

/* ---------------------------------------------------------------- run */
const index = decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8")));
const embed = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
const vec = async (t) => Array.from((await embed(t, EMBED_OPTIONS)).data);

/* What the app sends for one owner message (and earlier turns), for a pet or none: evidence after the animal filter. */
/* The search runs as the app runs it (species = the selected pet's); the animal filter uses the pet's animal, or with
   no pet selected, the animal the question names ("pusa ko" too), as found after the first test run (2026-11-28). */
async function sendFor(turns, pet, { species = (pet?.species || "").toLowerCase(), filter = species || speciesOf(withEnglish(turns.join(" "))) || "" } = {}) {
  const messages = turns.map((t) => ({ role: "user", content: pet ? petAsSpecies(t, pet) : t }));
  const q = queryText(messages), last = messages.at(-1).content;
  const results = search(index, await vec(q), q, { species, limit: 12 }).filter((e) => allowed(e, filter)).slice(0, 3);
  const evidence = planAnswer(index, results, q, last).evidence.filter((e) => allowed(e, filter));
  if (!splitFor.size) return { q, results, evidence };
  const swap = (list) => [...new Map(list.map((e) => asSplit(e, filter)).map((e) => [e.of || e.id, e])).values()];
  return { q, results: swap(results), evidence: swap(evidence) };
}
const TESTS_ONLY = process.argv.includes("--tests-only");

mkdirSync(OUT, { recursive: true });
const testIds = new Set(jsonl("ai-server/data/a2/test_real_100.jsonl").map((r) => r.id));
const pool = jsonl("ai-server/data/a2/questions.jsonl").filter((r) => !r.dropped && r.kind === "question" && !testIds.has(r.id))
  .sort((a, b) => hash("v8draft" + a.id) - hash("v8draft" + b.id)).slice(0, POOL);
const train = [], near = [];
let done = 0, otherAnimal = 0;
for (const r of TESTS_ONLY ? [] : pool) {
  if (train.length >= N_ANSWER && near.length >= N_NEAR) break;
  const pet = petFor(r.text, r.id);
  if (V8DRAFT2 && namesOtherAnimal(r.text, pet.species.toLowerCase())) { otherAnimal++; continue; }
  const s = await sendFor([r.text], pet);
  if (s.evidence.length && train.length < N_ANSWER) train.push({ r, pet, entries: s.evidence, kind: "answer" });
  else if (!s.evidence.length && near.length < N_NEAR && s.results.length) near.push({ r, pet, entries: s.results.filter((e) => e.kind !== "guide").slice(0, 2), kind: "nearMiss" });
  if (++done % 500 === 0) console.log(`  ${done} searched: ${train.length} with a passage, ${near.length} near misses`);
}
const rows = [], maps = [];
const add = (out, id, kind, question, earlier, pet, entries, extra = {}) => {
  const g = groupsFor(entries);
  const prompt = promptFor({ question, earlier, pet, block: g.text });
  out.push({ id, kind, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }], ...(kind === "nearMiss" ? { expected: "0" } : {}), ...extra });
  maps.push({ id, kind, question, pet: pet?.id || null, passages: entries.map((e) => e.of || e.id), groups: g.groups, urgent: g.urgent });
};
for (const t of [...train, ...near]) add(rows, t.r.id, t.kind, t.r.text, [], t.pet, t.entries, { source: t.r.source });
if (V8DRAFT2 && !TESTS_ONLY) {
  // The baseline's score for each prompt (as v8draft-replies.mjs groupScores) and whether search says "answer".
  const MIN = JSON.parse(readFileSync(join(ROOT, "ai-server/results/v8draft/baseline-limits.json"), "utf8")).limits.min;
  const byId = new Map(maps.map((m) => [m.id, m]));
  const entryOf = new Map([...train, ...near].flatMap((t) => t.entries.map((e) => [e.of || e.id, e])));
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const colab = [];
  for (const [i, row] of rows.entries()) {
    const m = byId.get(row.id), t = [...train, ...near][i];
    const q = await vec(withEnglish(m.question));
    let top = null;
    for (const g of m.groups) {
      const units = passageUnits(passageBody(fullSource(entryOf.get(g.passage)).text));
      const s = dot(q, await vec(passageLines(units, g.units).join(" ")));
      if (top === null || s > top) top = s;
    }
    row.top_score = top === null ? null : Math.round(top * 10000) / 10000;
    row.search_answer = row.kind === "answer" && top !== null && top >= MIN;
    colab.push({ id: row.id, kind: row.kind, messages: row.messages, source: row.source, question: m.question, species: (t.pet?.species || "").toLowerCase(),
      n_groups: m.groups.length, has_urgent: m.urgent.length > 0, top_score: row.top_score, search_answer: row.search_answer });
  }
  mkdirSync(join(OUT, "colab"), { recursive: true });
  writeFileSync(join(OUT, "train_prompts.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  writeFileSync(join(OUT, "colab", "train_prompts_v4.jsonl"), colab.map((r) => JSON.stringify(r)).join("\n") + "\n");
  writeFileSync(join(OUT, "groups.jsonl"), maps.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const lens = rows.map((r) => words(r.messages.map((m) => m.content).join(" "))).sort((a, b) => a - b);
  console.log({ searched: done, skippedOtherAnimal: otherAnimal, train: train.length, nearMiss: near.length, min: MIN,
    searchAnswer: rows.filter((r) => r.search_answer).length, answerBelowMin: rows.filter((r) => r.kind === "answer" && !r.search_answer).length,
    nearMissAboveMin: rows.filter((r) => r.kind === "nearMiss" && r.top_score >= MIN).length,
    teamTags: team.size, splitsUsed: [...splitFor.keys()], words: { median: lens[lens.length >> 1], max: lens.at(-1) } });
  process.exit(0);
}
// --tests-only: the training prompts (already labeled on Colab) stay exactly as they are.
if (TESTS_ONLY && !V8DRAFT2) maps.push(...readFileSync(join(OUT, "groups.jsonl"), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((m) => m.kind === "answer" || m.kind === "nearMiss"));
else if (!TESTS_ONLY) writeFileSync(join(OUT, "train_prompts.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");

// Tests: the benchmark (112; 99 scored), the pet test (the 68 prompts v6 answered), the new 100 real questions.
const tests = [];
const SKIPPED = new Set("r11,r20,r30,r32,m03,m08,m09,f02,f03,f06,f07,f12,w04".split(","));
for (const c of jsonl("ai-server/data/retrieval_eval.jsonl")) {
  const s = await sendFor(c.turns, null, { species: c.species || "" });
  add(tests, c.id, "benchmark", c.turns.at(-1), c.turns.slice(0, -1), null, s.evidence, { scored: !SKIPPED.has(c.id) });
}
const evalPets = new Map(JSON.parse(readFileSync(join(ROOT, "ai-server/data/training_pets.json"), "utf8")).pets.filter((p) => p.split === "eval").map((p) => [p.id, p]));
const cases = new Map([...jsonl("ai-server/data/retrieval_eval.jsonl"), ...jsonl("ai-server/data/heldout_eval.jsonl"), ...jsonl("ai-server/data/sprint_eval.jsonl")].map((c) => [c.id, c]));
for (const a of jsonl("ai-server/results/pets/answers-v6final.jsonl")) {
  // Answer ids are the pet id's first 8 characters, then the case id ("5a054b20-y2"); ages as of today, as eval-pets.mjs.
  const cut = a.id.indexOf("-");
  const pet = asOfToday([...evalPets.values()].find((p) => p.id.startsWith(a.id.slice(0, cut))));
  const c = cases.get(a.id.slice(cut + 1));
  const s = await sendFor(c.turns, pet);
  add(tests, a.id, "petTest", c.turns.at(-1), c.turns.slice(0, -1), pet, s.evidence);
}
for (const r of jsonl("ai-server/data/a2/test_real_100.jsonl")) {
  const s = await sendFor([r.text], null, { species: "" });
  add(tests, r.id, "new100", r.text, [], null, s.evidence);
}
writeFileSync(join(OUT, "test_prompts.jsonl"), tests.map((r) => JSON.stringify(r)).join("\n") + "\n");
writeFileSync(join(OUT, V8DRAFT2 ? "test_groups.jsonl" : "groups.jsonl"), maps.map((r) => JSON.stringify(r)).join("\n") + "\n");
const len = (r) => words(r.messages.map((m) => m.content).join(" "));
const lens = [...rows, ...tests].map(len).sort((a, b) => a - b);
console.log({ searched: done, train: train.length, nearMiss: near.length, tests: tests.length, testsWithNoPassage: tests.filter((t) => !maps.find((m) => m.id === t.id)?.groups.length).length,
  teamTags: team.size, draftTagsUsed: 407 - team.size, words: { median: lens[lens.length >> 1], p95: lens[Math.floor(lens.length * 0.95)], max: lens.at(-1) } });
