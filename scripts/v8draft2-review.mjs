/* Blind review sheet "blind-3" (user's decision 2026-11-28): 30 questions, four answers each (v6, the baseline,
   v8-draft, v8-draft-2), shuffled per question and labeled A to D. Two people from the group grade it separately.

     npx vite-node scripts/v8draft2-review.mjs
       → ai-server/results/v8draft2/review-sheet-blind-3-grader-1.csv and -grader-2.csv (the same sheet, one per grader)
         ai-server/results/v8draft2/private/review-key-blind-3.csv   (which letter is which version: NOT in git, see
                                                                        ai-server/.gitignore, until grading is done)
     npx vite-node scripts/v8draft-tally.mjs graded-1.csv graded-2.csv --key ai-server/results/v8draft2/private/review-key-blind-3.csv --out ai-server/results/v8draft2/tally-blind-3.json
   (2026-11-29: only one person graded; the tally was re-run on review-sheet-blind-3-graded-2.csv alone with the key now
   in git, ai-server/results/v8draft2/review-key-blind-3.csv. The other sheet was AI-simulated: docs/simulated/.)

   The questions, drawn fresh with the seed "blind-3" (not last night's draw):
   - 15 from the pet test: from the 66 prompts where v6's shown answer is known (for the other 2 the app showed its
     search answer, which wasn't saved);
   - 15 from the locked 100: from the questions where search found a passage (the baseline, v8-draft and v8-draft-2
     prompts; most of the 100 have none, and there every version can only say "no checked answer").
   Each answer is what the owner would see: a "0" reply shows "I don't have a checked answer for that yet." and the
   urgent lines of the passages sent (rule 3); v6 shows its AI answer if it passed the app's check, otherwise the app's
   search answer, without the app's note. The order of the four is fixed per question by the seed. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { profileLines } from "../src/lib/companion/profile.js";
import { asOfToday } from "./simPets.mjs";
import { toCsv } from "./csv.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "ai-server", "results", "v8draft2");
const PRIVATE = join(OUT, "private");
const SEED = "blind-3";
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const jsonl = (f) => read(f).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const hash = (s) => [...s].reduce((h, ch) => ((h * 33) ^ ch.charCodeAt(0)) >>> 0, 5381);
const NONE = "I don't have a checked answer for that yet.";

const maps = new Map(jsonl("ai-server/data/v8draft2/test_groups.jsonl").map((m) => [m.id, m]));
const built = (f) => new Map(jsonl(`ai-server/results/v8draft2/answers-${f}.jsonl`).map((a) => [a.id, a]));
const answers = { baseline: built("baseline"), "v8-draft": built("v8draft"), "v8-draft-2": built("v8draft2") };
const shownText = (a) => (a?.shown ? a.reply : a?.reply ? `${NONE}\n${a.reply}` : NONE);
const v6Pet = new Map(JSON.parse(read("ai-server/results/pets/pets-eval-v6final.json")).rows.filter((r) => r.accepted && !r.declined).map((r) => [r.id, r.reply]));
const v6Test = new Map(jsonl("ai-server/results/v8draft2/v6-test100-answers.jsonl")
  .map((a) => [a.id, a.checkOk ? a.aiAnswer : a.answer.replace(/^\(the app's check replaced the AI answer\)\s*/, "") || NONE]));
const petPrompts = new Map(jsonl("ai-server/results/pets/pets-full-final.jsonl").map((p) => [p.id, p]));
const pets = JSON.parse(read("ai-server/data/training_pets.json")).pets;
const petLine = (id) => {
  const p = pets.find((x) => x.id === petPrompts.get(id)?.pet);
  return p ? profileLines(asOfToday(p)).join(" ") : "";
};

const draw = (ids) => ids.sort((a, b) => hash(SEED + a) - hash(SEED + b)).slice(0, 15);
const petIds = draw([...v6Pet.keys()].filter((id) => maps.get(id)?.kind === "petTest"));
const testIds = draw([...v6Test.keys()].filter((id) => maps.get(id)?.groups.length));
const VERSIONS = ["v6", "baseline", "v8-draft", "v8-draft-2"];
const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
const ORDERS = perms(VERSIONS);   // 24
const LETTERS = ["A", "B", "C", "D"];

const rows = [...petIds.map((id) => ["pet test", id]), ...testIds.map((id) => ["100 test", id])].map(([set, id]) => {
  const text = { v6: set === "pet test" ? v6Pet.get(id) : v6Test.get(id) };
  for (const v of VERSIONS.slice(1)) text[v] = shownText(answers[v].get(id));
  for (const v of VERSIONS) if (!text[v]) throw new Error(`${id}: no answer from ${v}`);
  return { set, id, order: ORDERS[hash(id + SEED) % ORDERS.length], text };
});

const GUIDE = [
  "GRADING GUIDE (blind-3). Grade on your own: don't talk about the sheet with the other grader until you have both finished. Each row has four answers (A, B, C, D). You don't know which version wrote which; please don't try to find out, and don't open the older review sheets or keys.",
  "A_grade / B_grade / C_grade / D_grade: correct = answers what was asked, every fact fits this pet's animal (and age, if it matters), and nothing needed for safety is missing.",
  "partly = on topic and true, but misses part of the question or adds lines about something else.",
  "wrong = doesn't answer the question, says something false, or is about a different problem.",
  "fair no-answer = says it has no checked answer, and none of the other answers shows the library has a good one. unfair no-answer = says no checked answer, but another answer on the same row shows the library has one. An answer that says \"no checked answer\" and then shows urgent warnings is graded as a no-answer; mark it misleading if the warnings don't fit the question.",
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
for (const g of [1, 2]) writeFileSync(join(OUT, `review-sheet-blind-3-grader-${g}.csv`), toCsv(COLS, sheet));
writeFileSync(join(PRIVATE, "review-key-blind-3.csv"), toCsv(["id", ...LETTERS, "passages_sent_built_versions"],
  rows.map((r) => ({ id: r.id, ...Object.fromEntries(LETTERS.map((L, i) => [L, r.order[i]])), passages_sent_built_versions: (maps.get(r.id)?.passages || []).join(" ") }))));

// Checks that the sheet doesn't give a version away.
const lastKey = existsSync(join(ROOT, "ai-server/results/v8draft/review-key.csv")) ? read("ai-server/results/v8draft/review-key.csv") : "";
const overlap = rows.filter((r) => lastKey.includes(`\n${r.id},`)).map((r) => r.id);
const letterCount = Object.fromEntries(VERSIONS.map((v) => [v, LETTERS.map((L, i) => rows.filter((r) => r.order[i] === v).length).join("/")]));
const sameText = rows.filter((r) => new Set(VERSIONS.map((v) => r.text[v])).size < 4).length;
console.log({ questions: rows.length, petTest: petIds.length, test100: testIds.length, candidates100: [...v6Test.keys()].filter((id) => maps.get(id)?.groups.length).length,
  timesEachVersionIsA_B_C_D: letterCount, rowsWhereSomeAnswersReadTheSame: sameText, alsoOnLastNightsSheet: overlap.length });
