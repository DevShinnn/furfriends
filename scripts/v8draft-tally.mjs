/* v8-draft sprint (2026-11-28): tallies the graded blind review sheet(s), unblinded with the key.

     npx vite-node scripts/v8draft-tally.mjs graded1.csv [graded2.csv] [--key ai-server/results/v8draft/review-key.csv] [--out tally.json]
     blind-3 (four versions, A-D; 2026-11-28): --key ai-server/results/v8draft2/private/review-key-blind-3.csv
       --out ai-server/results/v8draft2/tally-blind-3.json (the letters and versions are read from the key)
       → counts per version (overall, and per set: pet test / new 100), and with two graders, where they disagreed;
         ai-server/results/v8draft/tally.json

   Read from each answer's columns (A, B, C → the version in review-key.csv):
     grade           correct / partly / wrong / fair no-answer / unfair no-answer (a blank or anything else: "ungraded")
     wrong_animal    yes / no          misleading    yes / no
     best            a letter, several letters ("A,B": each counts), or tie
     urgent_should_show   per letter, "A: yes, C: no" (only meaningful where that answer's urgent lines were left out)
   Rows whose set is GUIDE are the grading guide and are skipped.
   --sets <blank sheet.csv>: for graded sheets without a set column (e.g. docs/simulated/SIMULATED-blind-4-grader-*.csv),
     each row's set is taken from the blank review sheet by id. */
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readCsv } from "./csv.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const keyAt = args.includes("--key") ? args[args.indexOf("--key") + 1] : join(ROOT, "ai-server", "results", "v8draft", "review-key.csv");
const outAt = args.includes("--out") ? args[args.indexOf("--out") + 1] : join(ROOT, "ai-server", "results", "v8draft", "tally.json");
const setsAt = args.includes("--sets") ? args[args.indexOf("--sets") + 1] : null;
const files = args.filter((a, i) => !a.startsWith("--") && !["--key", "--out", "--sets"].includes(args[i - 1]));
const setOf = setsAt ? new Map(readCsv(setsAt).filter((r) => r.id).map((r) => [r.id, r.set])) : null;
if (!files.length || files.length > 2) throw new Error("Give one or two graded sheets: npx vite-node scripts/v8draft-tally.mjs graded1.csv [graded2.csv]");
const key = new Map(readCsv(keyAt).map((k) => [k.id, k]));
const LETTERS = ["A", "B", "C", "D"].filter((L) => [...key.values()].some((k) => k[L]));
const VERSIONS = [...new Set([...key.values()].flatMap((k) => LETTERS.map((L) => k[L])))].sort();
const GRADES = ["correct", "partly", "wrong", "fair no-answer", "unfair no-answer"];

const clean = (v) => String(v || "").trim().toLowerCase().replace(/[‐-―]/g, "-").replace(/\s+/g, " ");
const grade = (v) => {
  const g = clean(v).replace(/no answer/, "no-answer");
  if (/^unfair/.test(g)) return "unfair no-answer";
  if (/^fair/.test(g)) return "fair no-answer";
  if (/^correct/.test(g)) return "correct";
  if (/^part/.test(g)) return "partly";
  if (/^wrong/.test(g)) return "wrong";
  return "ungraded";
};
const yes = (v) => /^y/.test(clean(v));
const answered = (v) => clean(v) !== "";
const bestLetters = (v) => (clean(v) === "tie" ? ["tie"] : [...new Set((clean(v).toUpperCase().match(/\b[ABCD]\b/g) || []))]);
const urgentMarks = (v) => Object.fromEntries([...String(v || "").matchAll(/\b([ABCD])\s*[:=-]\s*(yes|no|y|n)\b/gi)].map((m) => [m[1].toUpperCase(), /^y/i.test(m[2])]));

/* One grader's sheet → per row and letter: { id, set, letter, version, grade, wrongAnimal, misleading, best, urgent } */
function read(file) {
  if (!existsSync(file)) throw new Error(`No such file: ${file}`);
  const rows = readCsv(file).map((r) => (setOf && !r.set && r.id ? { ...r, set: setOf.get(r.id) } : r)).filter((r) => r.set && r.set !== "GUIDE");
  const out = [], problems = [];
  for (const r of rows) {
    const k = key.get(r.id);
    if (!k) { problems.push(`${r.id}: not in the key`); continue; }
    const best = bestLetters(r.best), urgent = urgentMarks(r.urgent_should_show);
    for (const L of LETTERS) {
      out.push({ id: r.id, set: r.set, letter: L, version: k[L], grade: grade(r[`${L}_grade`]),
        wrongAnimal: yes(r[`${L}_wrong_animal`]), misleading: yes(r[`${L}_misleading`]),
        wrongAnimalMarked: answered(r[`${L}_wrong_animal`]), misleadingMarked: answered(r[`${L}_misleading`]),
        best: best.includes(L), tie: best[0] === "tie", hadUrgentLeftOut: answered(r[`${L}_urgent_left_out`]),
        urgent: L in urgent ? urgent[L] : null, grader: r.checked_by || file });
    }
  }
  const missing = [...key.keys()].filter((id) => !rows.some((r) => r.id === id));
  if (missing.length) problems.push(`missing rows: ${missing.join(", ")}`);
  return { file, rows: out, questions: rows.length, problems };
}

function counts(rows) {
  const by = {};
  for (const v of VERSIONS) {
    const rs = rows.filter((r) => r.version === v);
    by[v] = { answers: rs.length, ...Object.fromEntries([...GRADES, "ungraded"].map((g) => [g, rs.filter((r) => r.grade === g).length])),
      wrongAnimal: rs.filter((r) => r.wrongAnimal).length, misleading: rs.filter((r) => r.misleading).length, best: rs.filter((r) => r.best).length,
      urgentLeftOut: rs.filter((r) => r.hadUrgentLeftOut).length,
      urgentShouldShow: `${rs.filter((r) => r.urgent === true).length} yes, ${rs.filter((r) => r.urgent === false).length} no, ${rs.filter((r) => r.hadUrgentLeftOut && r.urgent === null).length} not marked` };
  }
  return by;
}

const graders = files.map(read);
const result = { key: relative(ROOT, keyAt).split("\\").join("/"), graders: [] };   // no local paths in what's shared
for (const g of graders) {
  const ties = new Set(g.rows.filter((r) => r.tie).map((r) => r.id)).size;
  const summary = { file: g.file, questions: g.questions, problems: g.problems, ties, all: counts(g.rows),
    ...Object.fromEntries([...new Set(g.rows.map((r) => r.set))].map((set) => [set, counts(g.rows.filter((r) => r.set === set))])) };
  result.graders.push(summary);
  console.log(`\n=== ${g.file}: ${g.questions} questions${g.problems.length ? `; PROBLEMS: ${g.problems.join("; ")}` : ""}; best = tie on ${ties}`);
  for (const part of Object.keys(summary).filter((k) => !["file", "questions", "problems", "ties"].includes(k))) { console.log(`\n${part}`); console.table(summary[part]); }
}

/* Two graders: where they disagreed, per answer (unblinded), and how often they agreed. */
if (graders.length === 2) {
  const [a, b] = graders;
  const other = new Map(b.rows.map((r) => [`${r.id}/${r.letter}`, r]));
  const fields = [["grade", (r) => r.grade], ["wrong animal", (r) => (r.wrongAnimal ? "yes" : "no")], ["misleading", (r) => (r.misleading ? "yes" : "no")],
    ["best", (r) => (r.tie ? "tie" : r.best ? "best" : "-")], ["urgent should show", (r) => (r.urgent === null ? "-" : r.urgent ? "yes" : "no")]];
  const agree = {}, disagreements = [];
  for (const [name, get] of fields) agree[name] = { same: 0, of: 0 };
  for (const r of a.rows) {
    const s = other.get(`${r.id}/${r.letter}`);
    if (!s) continue;
    for (const [name, get] of fields) {
      if (name === "urgent should show" && !r.hadUrgentLeftOut) continue;
      agree[name].of++;
      if (get(r) === get(s)) agree[name].same++;
      else disagreements.push({ id: r.id, set: r.set, letter: r.letter, version: r.version, field: name, [a.file]: get(r), [b.file]: get(s) });
    }
  }
  // Grades by version, side by side.
  const byVersion = Object.fromEntries(VERSIONS.map((v) => [v, disagreements.filter((d) => d.version === v && d.field === "grade").length]));
  result.agreement = agree;
  result.gradeDisagreementsByVersion = byVersion;
  result.disagreements = disagreements;
  console.log("\n=== Agreement between the two graders (same mark / answers compared)");
  console.table(Object.fromEntries(Object.entries(agree).map(([k, v]) => [k, `${v.same} of ${v.of}`])));
  console.log("Grade disagreements by version:", byVersion);
  console.log(`\n${disagreements.length} disagreements:`);
  for (const d of disagreements) console.log(`  ${d.id} (${d.set}) ${d.letter}=${d.version} ${d.field}: ${d[a.file]} vs ${d[b.file]}`);
}
writeFileSync(outAt, JSON.stringify(result, null, 1));
console.log(`\n→ ${relative(ROOT, outAt)}`);
