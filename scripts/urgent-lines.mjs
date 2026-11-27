/* v8 plan (user's decision 2026-11-27): a sheet for the team to confirm which library sentences are urgent.

     npx vite-node scripts/urgent-lines.mjs   → docs/urgent-lines/urgent-lines.csv, src/lib/companion/urgentMarks.json
                                                and the counts

   Reply rule 3 keeps urgent lines ("go to a vet now") in every reply. Until now "urgent" meant: the sentence has a word
   from a keyword list (URGENT in src/lib/companion/send.js). Keywords also catch facts ("bleeding may not show right
   away"), so every sentence they mark is listed once here, for a teammate to answer yes or no.

   Sentences: every sentence of the 397 library passages and the 10 split passages (ai-server/data/passages/
   mixed_splits.json), cut the way the reply builder cuts them (src/lib/companion/sentences.js). A sentence that is in
   several passages ("Go to a vet now.") is one row, with all its passages listed. `needs` is what the sentence is
   always shown with (a list item's header), for context.

   Running it again keeps what the team wrote (team_urgent, checked_by, team_note), keeps rows the team added for a
   sentence the keywords missed, and writes the confirmed marks (team_urgent yes or no, with a name in checked_by) to
   src/lib/companion/urgentMarks.json. The code uses a confirmed mark instead of the keywords; a sentence without one
   keeps the keyword rule. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readCsv, toCsv } from "./csv.mjs";
import { passageBody, passageUnits } from "../src/lib/companion/sentences.js";
import { URGENT, fullSource } from "../src/lib/companion/send.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sheet = join(ROOT, "docs", "urgent-lines", "urgent-lines.csv");
const marksFile = join(ROOT, "src", "lib", "companion", "urgentMarks.json");
const library = JSON.parse(readFileSync(join(ROOT, "public", "knowledge", "index.json"), "utf8")).entries.filter((e) => !e.of);
const splits = JSON.parse(readFileSync(join(ROOT, "ai-server", "data", "passages", "mixed_splits.json"), "utf8")).splits;

const rows = new Map();   // sentence text → row
let occurrences = 0;
const passagesWithOne = new Set();
for (const e of [...library, ...splits]) {
  const units = passageUnits(passageBody(fullSource(e).text));
  for (const u of units) {
    const keyword = u.text.match(URGENT)?.[0];
    if (!keyword) continue;
    occurrences++;
    passagesWithOne.add(e.id);
    const row = rows.get(u.text) || { sentence: u.text, keyword, needs: u.needs.map((j) => units[j].text).join(" "), passages: [], first_title: e.q };
    row.passages.push(e.id);
    rows.set(u.text, row);
  }
}

const team = existsSync(sheet) ? readCsv(sheet).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.replace(/\r\n?/g, "\n")]))) : [];
const byText = new Map(team.map((r) => [r.sentence, r]));
const columns = ["sentence", "keyword", "needs", "passages", "first_title", "team_urgent", "checked_by", "team_note"];
const out = [...rows.values()].map((r) => ({ ...r, passages: r.passages.join(" "),
  team_urgent: byText.get(r.sentence)?.team_urgent || "", checked_by: byText.get(r.sentence)?.checked_by || "", team_note: byText.get(r.sentence)?.team_note || "" }));
// Rows the team added for a sentence the keywords missed.
const added = team.filter((r) => r.sentence && !rows.has(r.sentence));
mkdirSync(dirname(sheet), { recursive: true });
writeFileSync(sheet, toCsv(columns, [...out, ...added]));

const confirmed = [...out, ...added].filter((r) => /^(yes|no)$/i.test(r.team_urgent.trim()) && r.checked_by.trim());
const marks = Object.fromEntries(confirmed.map((r) => [r.sentence, /^yes$/i.test(r.team_urgent.trim())]));
writeFileSync(marksFile, `${JSON.stringify(marks, null, 1)}\n`);

console.log({
  passages: library.length + splits.length,
  sentencesMarkedByKeywords: rows.size,
  timesInPassages: occurrences,
  passagesWithAnUrgentSentence: passagesWithOne.size,
  rowsAddedByTeam: added.length,
  confirmed: confirmed.length,
  confirmedUrgent: confirmed.filter((r) => marks[r.sentence]).length,
});
