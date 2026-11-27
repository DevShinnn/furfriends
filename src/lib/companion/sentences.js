/* v8 groundwork (A5, not in the app yet): the units a companion reply is built from.

   Reply rule 1 of the v8 plan (docs/ai-v8-plan.md): every sentence of a reply is a whole sentence from a sent
   passage, an approved chat line or a profile template line. "Sentence" has to mean the same thing everywhere (the
   live guard, the baseline that picks sentences, the training data), so it's defined once here: a line of the text,
   without its list marker ("- ", "1. "), split further at sentence ends (". ", "! ", "? " before a capital letter
   or a number). A heading line ("Cats:", "Signs: a; b; c") is one unit. */
const MARKER = /^\s*(?:[-*•]|\d+[.)])\s+/;

export function sentencesOf(text) {
  return (text || "")
    .split(/\n+/)
    .map((line) => line.replace(MARKER, "").trim())
    .filter(Boolean)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/))
    .map((s) => s.trim())
    .filter(Boolean);
}

/* Two units are the same when they match word for word, ignoring case, spacing, curly quotes and the punctuation at
   the end ("Go to a vet now" = "Go to a vet now."). Nothing else is forgiven: a changed word is a different sentence. */
export const sameUnit = (s) => s.toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ")
  .replace(/[\s.!?;:,]+$/, "").trim();

/* A passage as it was sent (prompt.js sourcesFor), without the "Q: ..." line of a checked answer: a reply never
   repeats the question. */
export const passageBody = (text) => (/^Q: [^\n]*\nA: /.test(text || "") ? text.slice(text.indexOf("\nA: ") + 4) : text || "");
