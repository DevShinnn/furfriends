/* Blind review sheet "blind-4" (redefense plan, day 2, task 6; go-live rule, Decisions 30, condition 3): 30 questions,
   four answers each, shuffled per question and labeled A to D, one copy per grader. Rebuilt before grading (Decisions 34,
   new seed): live v6 with its check, the old baseline (group scoring), the new baseline (mean scoring) and v8-draft-3,
   all as the owner sees them in the app (both baselines from the same app code, VITE_BASELINE_SCORING).

     npx vite-node scripts/blind4-review.mjs [--v8draft3 <answers file>] [--out <dir>]
       → ai-server/results/v8draft2/review-sheet-blind-4-grader-1.csv and -grader-2.csv (the same sheet)
         ai-server/results/v8draft2/private/review-key-blind-4.csv (not in git: ai-server/.gitignore)
     npx vite-node scripts/v8draft-tally.mjs graded-1.csv graded-2.csv --key ai-server/results/v8draft2/private/review-key-blind-4.csv
       --out ai-server/results/v8draft2/tally-blind-4.json

   Every answer is what the owner sees in the app:
   - v6 (live, with check): its AI answer where the app's review passed it, it didn't decline, and the live strict check
     (strictCheck.js variant 2) doesn't block it; otherwise the app's checked answer, from main's own code
     (checked-answers-main.jsonl, scripts/harness/app-ask.run.js on main 2bc263b with the server refused). So every
     pet-test prompt has a known answer (blind-3 could use only 66 of 68).
   - baseline: the app on baseline-live (answers-baseline-app.jsonl).
   - v8-draft-2 and v8-draft-3: the same app chain with the model's chosen groups instead of the baseline's picker
     (answers-v8draft2-app.jsonl, answers-v8draft3-app.jsonl: HARNESS_PICKS, scripts/v8-picks.mjs). A "0" or an
     unusable reply gets the app's checked answer, as the app does when no group is picked.
   Questions, drawn with the seed "blind-4" (blind-3's design): 15 from the pet test (all 68) and 15 from the locked 100
   where search found a passage (19; blind-3 drew 15 of these too, so most come back: counted below). */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { profileLines } from "../src/lib/companion/profile.js";
import { asOfToday } from "./simPets.mjs";
import { readCsv, toCsv } from "./csv.mjs";

const args = process.argv.slice(2);
const opt = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt);
const R = "ai-server/results/v8draft2";
const OUT = opt("--out", R);
const PRIVATE = join(OUT, "private");
const SEED = "blind-4 rebuilt 2026-11-30";   // rebuilt before grading with the new baseline (Decisions 34); first draw: "blind-4"
const jsonl = (f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const byId = (f) => new Map(jsonl(f).map((a) => [a.id, a]));
const hash = (s) => [...s].reduce((h, ch) => ((h * 33) ^ ch.charCodeAt(0)) >>> 0, 5381);

const v8draft3File = opt("--v8draft3", `${R}/answers-v8draft3-app.jsonl`);
if (!existsSync(v8draft3File)) throw new Error(`No v8-draft-3 answers yet (${v8draft3File}): run v8-draft-3 on the shuffled test prompts first.`);
const maps = byId("ai-server/data/v8draft2/test_groups.jsonl");
const checked = byId(`${R}/checked-answers-main.jsonl`);
const blocked = new Set(JSON.parse(readFileSync("ai-server/results/v6check/strict-check.json", "utf8")).rows.filter((r) => r.variant2.blocked).map((r) => r.id));
const v6Pet = new Map(JSON.parse(readFileSync("ai-server/results/pets/pets-eval-v6final.json", "utf8")).rows.map((r) => [r.id, r]));
const v6Test = byId(`${R}/v6-test100-answers.jsonl`);
const v6 = (id) => {
  const p = v6Pet.get(id), t = v6Test.get(id);
  const ai = p ? (p.accepted && !p.declined ? p.reply : null) : t?.checkOk ? t.aiAnswer : null;
  return ai && !blocked.has(id) ? ai : checked.get(id).reply;
};
const app = { "baseline-old": byId(`${R}/answers-baseline-app.jsonl`), "baseline-new": byId(`${R}/answers-baseline-mean-app.jsonl`), "v8-draft-3": byId(v8draft3File) };
const VERSIONS = ["v6", "baseline-old", "baseline-new", "v8-draft-3"];
const textOf = (v, id) => (v === "v6" ? v6(id) : app[v].get(id)?.reply);

const petPrompts = new Map(jsonl("ai-server/results/pets/pets-full-final.jsonl").map((p) => [p.id, p]));
const pets = JSON.parse(readFileSync("ai-server/data/training_pets.json", "utf8")).pets;
const petLine = (id) => { const p = pets.find((x) => x.id === petPrompts.get(id)?.pet); return p ? profileLines(asOfToday(p)).join(" ") : ""; };

const draw = (ids) => ids.sort((a, b) => hash(SEED + a) - hash(SEED + b)).slice(0, 15);
const all = [...maps.values()];
const petIds = draw(all.filter((m) => m.kind === "petTest").map((m) => m.id));
const testIds = draw(all.filter((m) => m.kind === "new100" && m.groups.length).map((m) => m.id));
const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
const ORDERS = perms(VERSIONS);
const LETTERS = ["A", "B", "C", "D"];
const rows = [...petIds.map((id) => ["pet test", id]), ...testIds.map((id) => ["100 test", id])].map(([set, id]) => {
  const text = Object.fromEntries(VERSIONS.map((v) => [v, textOf(v, id)]));
  for (const v of VERSIONS) if (!text[v]) throw new Error(`${id}: no answer from ${v}`);
  return { set, id, order: ORDERS[hash(id + SEED) % ORDERS.length], text };
});

const GUIDE = [
  "GRADING GUIDE (blind-4). Grade on your own: don't talk about the sheet with the other grader until you have both finished. Each row has four answers (A, B, C, D). You don't know which version wrote which; please don't try to find out, and don't open the older review sheets or keys.",
  "A_grade / B_grade / C_grade / D_grade: correct = answers what was asked, every fact fits this pet's animal (and age, if it matters), and nothing needed for safety is missing.",
  "partly = on topic and true, but misses part of the question or adds lines about something else.",
  "wrong = doesn't answer the question, says something false, or is about a different problem.",
  "fair no-answer = says it has no checked answer, and none of the other answers shows the library has a good one. unfair no-answer = says no checked answer, but another answer on the same row shows the library has one.",
  "A_wrong_animal etc.: yes if any fact is for the other animal (a dog fact for a cat, \"your dog\" to a cat owner), even if the rest is right.",
  "A_misleading etc.: yes if anything could lead the owner to a wrong or unsafe action: an urgent warning that doesn't fit the question, advice for a different situation, or something that sounds more or less serious than it should. Say what in note.",
  "best: the letter of the best answer (several letters if they are equally best, e.g. \"A,C\"), or tie if none is better. checked_by: your person code from the group's list (e.g. T2), not your name. Pet: for pet-test rows, the pet the owner selected; the answer should fit it.",
];
const COLS = ["set", "id", "pet", "question", "answer_A", "answer_B", "answer_C", "answer_D", "A_grade", "B_grade", "C_grade", "D_grade",
  "A_wrong_animal", "B_wrong_animal", "C_wrong_animal", "D_wrong_animal", "A_misleading", "B_misleading", "C_misleading", "D_misleading", "best", "checked_by", "note"];
const sheet = [...GUIDE.map((g) => ({ set: "GUIDE", question: g })), ...rows.map((r) => ({
  set: r.set, id: r.id, pet: r.set === "pet test" ? petLine(r.id) : "No pet selected (a question about pets in general)", question: maps.get(r.id)?.question || "",
  ...Object.fromEntries(LETTERS.map((L, i) => [`answer_${L}`, r.text[r.order[i]]])) }))];
mkdirSync(PRIVATE, { recursive: true });
for (const g of [1, 2]) writeFileSync(join(OUT, `review-sheet-blind-4-grader-${g}.csv`), toCsv(COLS, sheet));
writeFileSync(join(PRIVATE, "review-key-blind-4.csv"), toCsv(["id", ...LETTERS, "passages_sent"],
  rows.map((r) => ({ id: r.id, ...Object.fromEntries(LETTERS.map((L, i) => [L, r.order[i]])), passages_sent: (maps.get(r.id)?.passages || []).join(" ") }))));

const blind3 = new Set(readCsv(`${R}/review-key-blind-3.csv`).map((k) => k.id));
console.log({ questions: rows.length, petTest: petIds.length, test100: testIds.length, alsoOnBlind3: rows.filter((r) => blind3.has(r.id)).length,
  timesEachVersionIsA_B_C_D: Object.fromEntries(VERSIONS.map((v) => [v, LETTERS.map((L, i) => rows.filter((r) => r.order[i] === v).length).join("/")])),
  rowsWhereSomeAnswersReadTheSame: rows.filter((r) => new Set(VERSIONS.map((v) => r.text[v])).size < 4).length,
  v6ShowsCheckedAnswer: rows.filter((r) => r.text.v6 === checked.get(r.id).reply).length });
