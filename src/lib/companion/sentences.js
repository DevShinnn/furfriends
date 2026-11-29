/* v8 groundwork (A5, not in the app yet): the units a companion reply is built from.

   Reply rule 1 of the v8 plan (docs/ai-v8-plan.md): every sentence of a reply is a whole sentence from a sent
   passage, an approved chat line or a profile template line. "Sentence" has to mean the same thing everywhere (the
   live guard, the baseline that picks sentences, the training data), so it's defined once here: a line of the text,
   without its list marker ("- ", "1. "), split further at sentence ends (". ", "! ", "? " before a capital letter
   or a number). A heading line ("Cats:", "Signs: a; b; c") is one unit.
   Not split: after "No." (or "s.", "Sec.", "Art.") before a number ("Executive Order No. 84", "No. 1, s. 2008"), or
   after "e.g.", "i.e.", "vs.", "Dr.". Checked on every library passage (tests/companion.test.js, round trip).
   Replies are joined with line breaks: 544 library units (mostly list items) have no full stop, so joined with
   spaces two of them would read as one sentence and fail the guard. */
const MARKER = /^\s*(?:[-*•]|\d+[.)])\s+/;
const BEFORE_NUMBER = /\b(No|Nos|s|Sec|Art|Vol|p|pp)\.$/;
const ALWAYS_JOINED = /\b(e\.g|i\.e|vs|Dr|Mr|Mrs|Ms|St)\.$/;

function splitLine(line) {
  const parts = line.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/);
  const out = [];
  for (const p of parts) {
    const prev = out.at(-1);
    if (prev && (ALWAYS_JOINED.test(prev) || (BEFORE_NUMBER.test(prev) && /^\d/.test(p)))) out[out.length - 1] = `${prev} ${p}`;
    else out.push(p);
  }
  return out;
}

export function sentencesOf(text) {
  return (text || "")
    .split(/\n+/)
    .map((line) => line.replace(MARKER, "").trim())
    .filter(Boolean)
    .flatMap(splitLine)
    .map((s) => s.trim())
    .filter(Boolean);
}

/* The units of a passage with what each needs beside it (reply rule added 2026-11-27, docs/ai-v8-plan.md Decisions 16):
     - a list item needs its header: the last unit of the nearest line above it that isn't a list item, even across a
       blank line ("Benefits include:", "What to do now:", "To move your pet safely:" + blank line + "- Protect
       yourself."). "Grapes and raisins" without "Toxic foods:" would say the opposite of the passage. A list that
       opens a passage has no header;
     - a sentence starting with "This", "These" or "That" needs the sentence before it (none if it opens the passage:
       then it refers to the owner's question, e.g. "This is an emergency.").
   Needs are followed through (a "This ..." after a list item also needs that item's header).
   And the other way (A5 fix, 2026-11-28, Decisions 20): a list header ending in ":" ("Go to the vet now if he:") is
   never shown without at least one of its items. `items` lists them (empty for any other unit); reply.js withContext
   brings them when none was picked, and the guard rejects a reply that shows such a header with none of them.
     → [{ i, text, marker, line, block, list, header, needs: [indices, in passage order], items: [indices] }] */
const NEEDS_BEFORE = /^(This|These|That)\b/;
export const isListHeader = (text) => /:\s*$/.test(text || "");

export function passageUnits(text) {
  const units = [];
  let block = 0, lastPlainLine = null;   // the units of the latest line above that isn't a list item
  (text || "").split("\n").forEach((raw, line) => {
    if (!raw.trim()) { block++; return; }
    const marker = (raw.match(MARKER) || [""])[0];
    const list = !!marker;
    const header = list && lastPlainLine?.length ? lastPlainLine.at(-1) : null;
    const mine = [];
    for (const s of splitLine(raw.replace(MARKER, "").trim()).map((x) => x.trim()).filter(Boolean)) {
      const i = units.length;
      units.push({ i, text: s, marker: mine.length ? "" : marker.trim(), line, block, list, header, needs: [], items: [] });
      mine.push(i);
    }
    if (!list) lastPlainLine = mine;
  });
  for (const u of units) {
    const direct = [u.header, NEEDS_BEFORE.test(u.text) && u.i > 0 ? u.i - 1 : null].filter((x) => x !== null);
    const seen = new Set();
    const walk = (i) => { if (seen.has(i)) return; seen.add(i); const v = units[i]; [v.header, NEEDS_BEFORE.test(v.text) && i > 0 ? i - 1 : null].forEach((j) => j !== null && walk(j)); };
    direct.forEach(walk);
    u.needs = [...seen].sort((a, b) => a - b);
  }
  for (const u of units) if (u.header !== null && isListHeader(units[u.header].text)) units[u.header].items.push(u.i);
  return units;
}

/* Two units are the same when they match word for word, ignoring case, spacing, curly quotes and the punctuation at
   the end ("Go to a vet now" = "Go to a vet now."). Nothing else is forgiven: a changed word is a different sentence. */
export const sameUnit = (s) => s.toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ")
  .replace(/[\s.!?;:,]+$/, "").trim();

/* The end of a passage cut at its word limit when sent (prompt.js sourcesFor adds " …"): a partial sentence that a
   reply may never use. 21 library passages are cut this way. */
export const isCutOff = (unit) => / …$/.test(unit);

/* A passage as it was sent (prompt.js sourcesFor), without the "Q: ..." line of a checked answer: a reply never
   repeats the question. */
export const passageBody = (text) => (/^Q: [^\n]*\nA: /.test(text || "") ? text.slice(text.indexOf("\nA: ") + 4) : text || "");
