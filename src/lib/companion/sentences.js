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
