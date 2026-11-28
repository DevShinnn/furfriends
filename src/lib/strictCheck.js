/* A stricter check of the trained model's (rag-v6's) answer, after checkAnswer (evidence.js) and before the owner sees
   it (2026-11-28, assistant.js). checkAnswer looks at laws, numbers, medicines and how much of the answer leans on a
   passage, so made-up text inside an otherwise copied answer got through: on 4 of the locked 100 questions v6 wrote
   headings such as "Goose:" and "Goose now:" (52 times in one answer, cut off at the end), and all 4 passed.

   The answer is blocked, and the app shows the search answer it shows whenever the model declines, if:
     - it has a word of 3 or more letters that isn't allowed (below);
     - a line appears more than twice;
     - it is cut off: it ends mid-word (no closing punctuation, and its last word isn't an allowed word, such as
       "Antihist"), or the model stopped at its length cap (`capped`, sent by the server: api/ask.py). A complete line
       without a full stop is not cut off (the user's decision, 2026-11-28: "which your vet will schedule").
   Allowed words, two variants (both tested on all saved v6 answers by scripts/v6-strict-check.mjs):
     1 (no `library`): the words of the passages sent (as clipped for the model), the owner's words and the pet's
       details (`context`, as for checkAnswer), and v6's fixed template words (v6TemplateWords.json, collected from v6's
       training format by scripts/v6-template-words.py), word for word. It blocked 19 mostly fine answers besides the
       4 "Goose" ones: v6 rewords lines and fills in passages from training.
     2 (`library`: libraryWords(index.entries); what the app uses): the same, plus every word of the whole library
       (every passage, full text; the first-aid guides as the model gets them), and other forms of the same word
       ("vomiting" for "vomit", "dogs" for "dog": wordForm()).
   Run on the reply with the model's own pet notes taken out (stripPetNotes), the text checkAnswer checks. */
import TEMPLATE from "./v6TemplateWords.json";
import { sourcesFor } from "./prompt";

const TEMPLATE_WORDS = new Set(TEMPLATE.words);
const wordsOf = (text) => (String(text || "").toLowerCase().match(/\p{L}+/gu) || []).filter((w) => w.length >= 3);
const END = /[.!?:;,)\]"'”’]\s*$/;

/* One form for a word and its other forms: "vomiting", "vomited", "vomits" → "vomit"; "dogs" → "dog"; "puppies" →
   "puppy". Rough on purpose, and both sides get the same treatment: a final s, es, ed, ing or ly comes off, then a
   final e. */
export function wordForm(w) {
  let f = w.replace(/['’ʼ]s$/, "");
  if (f.length > 4 && f.endsWith("ies")) f = `${f.slice(0, -3)}y`;
  else for (const end of ["ing", "ed", "es", "ly", "s"]) if (f.length - end.length >= 3 && f.endsWith(end)) { f = f.slice(0, -end.length); break; }
  return f.length > 3 && f.endsWith("e") ? f.slice(0, -1) : f;
}

/* Every word form of the whole library: each passage's source, question and full answer, and each first-aid guide as
   the model gets it (prompt.js sourcesFor). Worked out once per index. */
const libraryCache = new WeakMap();
export function libraryWords(entries) {
  if (!libraryCache.has(entries)) {
    const forms = new Set();
    for (const e of entries) {
      const guide = e.kind === "guide" ? sourcesFor([e]).map((s) => `${s.label}\n${s.text}`).join("\n") : "";
      for (const w of wordsOf(`${e.src || ""}\n${e.q || ""}\n${e.a || ""}\n${guide}`)) forms.add(wordForm(w));
    }
    libraryCache.set(entries, forms);
  }
  return libraryCache.get(entries);
}
const TEMPLATE_FORMS = new Set(TEMPLATE.words.map(wordForm));

export function strictCheck(answer, sources, { context = "", capped = false, library = null } = {}) {
  const given = wordsOf(`${sources.map((s) => `${s.label}\n${s.text}`).join("\n")}\n${context}`);
  let allowed;
  if (library) {
    const forms = new Set(given.map(wordForm));
    allowed = (w) => { const f = wordForm(w); return library.has(f) || forms.has(f) || TEMPLATE_FORMS.has(f); };
  } else {
    const known = new Set(given);
    allowed = (w) => known.has(w) || TEMPLATE_WORDS.has(w);
  }
  const unknown = [...new Set(wordsOf(answer).filter((w) => !allowed(w)))];
  const problems = [];
  if (unknown.length) problems.push(`words not allowed: ${unknown.slice(0, 8).join(", ")}`);
  const lines = String(answer || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const times = new Map();
  for (const l of lines) times.set(l.toLowerCase(), (times.get(l.toLowerCase()) || 0) + 1);
  const repeated = [...times].filter(([, n]) => n > 2);
  if (repeated.length) problems.push(`line repeated ${repeated[0][1]} times: ${repeated[0][0].slice(0, 40)}`);
  const last = lines.at(-1) || "";
  const lastWord = (last.toLowerCase().match(/\p{L}+/gu) || []).at(-1) || "";
  if (capped) problems.push("stopped at the length cap");
  else if (!END.test(last) && lastWord.length >= 3 && !allowed(lastWord)) problems.push(`cut off mid-word: ${lastWord}`);
  return { ok: !problems.length, problems, unknown };
}
