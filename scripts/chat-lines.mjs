/* The team's approved chat lines into the app (v8 plan A4; 2026-11-30: "no placeholder can show once they're approved").

     npx vite-node scripts/chat-lines.mjs [sheet.csv] [--out file]  → src/lib/companion/chatLinesApproved.json
     npx vite-node scripts/chat-lines.mjs [sheet.csv] --check       → the same, then fails while a type the app shows has no approved line

   The sheet: docs/chat-lines/chat-lines.csv (columns type, text, after_loss, written_by, checked_by, team_note). A row is
   approved when it has a text and a person code in checked_by (e.g. "T1", "T2 (AI-assisted)"); a draft nobody checked
   is skipped. The app (chatLines.js) uses only a type's approved lines once it has at least one, so its "[placeholder]"
   lines can't show again. Rows are refused (the script stops) when:
     - the type isn't one of the app's types, or after_loss isn't yes/no;
     - checked_by is Claude or another AI rather than a person;
     - the text still says "[placeholder]", or has a fill-in the type can't fill: {name} in a type without a pet's name
       (whichPet, griefOther, otherPets, otherAnimal), {others} outside otherPets, {animal} outside otherAnimal, or any
       other {...}.
   Reply rule 7 (chat lines never contain health facts) is the checkers' job: the script can't judge it. */
import { readFileSync, writeFileSync } from "node:fs";
import { readCsv } from "./csv.mjs";
import { CHAT_LINES, NO_NAME_TYPES } from "../src/lib/companion/chatLines.js";

const args = process.argv.slice(2);
const sheet = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--out") || "docs/chat-lines/chat-lines.csv";
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "src/lib/companion/chatLinesApproved.json";
// The types the app shows today (src/lib/assistant.js). --check fails while any of them is still a placeholder.
const APP_TYPES = ["otherAnimal"];

const problems = [], lines = {};
let unchecked = 0;
readCsv(sheet).forEach((r, i) => {
  const at = `row ${i + 2} (${r.type})`;
  const text = (r.text || "").trim(), by = (r.checked_by || "").trim();
  if (!text) return;
  if (!CHAT_LINES[r.type]) return problems.push(`${at}: unknown type`);
  if (!by) { unchecked++; return; }
  if (/\b(claude|ai|gpt|chatgpt|model)\b/i.test(by.replace(/\(AI-assisted\)/i, ""))) problems.push(`${at}: checked_by must be a person's code, not "${by}"`);
  if (!/^(yes|no)$/i.test((r.after_loss || "").trim())) problems.push(`${at}: after_loss must be yes or no`);
  if (/\[placeholder\]/i.test(text)) problems.push(`${at}: still a placeholder`);
  for (const [, v] of text.matchAll(/\{([^}]*)\}/g)) {
    const ok = (v === "name" && !NO_NAME_TYPES.includes(r.type)) || (v === "others" && r.type === "otherPets") || (v === "animal" && r.type === "otherAnimal");
    if (!ok) problems.push(`${at}: {${v}} can't be filled in for this type`);
  }
  (lines[r.type] ||= []).push({ text, afterLoss: /^yes$/i.test(r.after_loss.trim()) });
});
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
writeFileSync(OUT, JSON.stringify({ made: new Date().toLocaleDateString("en-CA"), source: sheet, lines }, null, 1) + "\n");
const placeholders = Object.keys(CHAT_LINES).filter((t) => !lines[t]?.length);
console.log({ approved: Object.fromEntries(Object.entries(lines).map(([t, l]) => [t, l.length])), uncheckedDrafts: unchecked, stillPlaceholder: placeholders });
const missing = APP_TYPES.filter((t) => placeholders.includes(t));
if (args.includes("--check") && missing.length) { console.error(`Not ready: the app still shows placeholder lines for ${missing.join(", ")}.`); process.exit(1); }
