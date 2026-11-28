/* A stricter check of the trained model's (rag-v6's) answer, after checkAnswer (evidence.js) and before the owner sees
   it (2026-11-28, assistant.js). checkAnswer looks at laws, numbers, medicines and how much of the answer leans on a
   passage, so made-up text inside an otherwise copied answer got through: on 4 of the locked 100 questions v6 wrote
   headings such as "Goose:" and "Goose now:" (52 times in one answer, cut off at the end), and all 4 passed.

   The answer is blocked, and the app shows the search answer it shows whenever the model declines, if:
     - it has a word of 3 or more letters that is in neither the passages sent, the owner's words and the pet's details
       (`context`, as for checkAnswer), nor v6's fixed template words (v6TemplateWords.json, collected from v6's training
       format by scripts/v6-template-words.py);
     - a line appears more than twice;
     - it is cut off: the last line ends without a full stop (or ! ? : ) and isn't a list item, or the model stopped at
       its length cap (`capped`, sent by the server: api/ask.py).
   Run on the reply with the model's own pet notes taken out (stripPetNotes), the text checkAnswer checks. Tested on all
   saved v6 answers by scripts/v6-strict-check.mjs. */
import TEMPLATE from "./v6TemplateWords.json";

const TEMPLATE_WORDS = new Set(TEMPLATE.words);
const wordsOf = (text) => (String(text || "").toLowerCase().match(/\p{L}+/gu) || []).filter((w) => w.length >= 3);
const END = /[.!?:)\]"'”’]\s*$/;
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s/;

export function strictCheck(answer, sources, { context = "", capped = false } = {}) {
  const known = new Set(wordsOf(`${sources.map((s) => `${s.label}\n${s.text}`).join("\n")}\n${context}`));
  const unknown = [...new Set(wordsOf(answer).filter((w) => !known.has(w) && !TEMPLATE_WORDS.has(w)))];
  const problems = [];
  if (unknown.length) problems.push(`words not in the passages: ${unknown.slice(0, 8).join(", ")}`);
  const lines = String(answer || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const times = new Map();
  for (const l of lines) times.set(l.toLowerCase(), (times.get(l.toLowerCase()) || 0) + 1);
  const repeated = [...times].filter(([, n]) => n > 2);
  if (repeated.length) problems.push(`line repeated ${repeated[0][1]} times: ${repeated[0][0].slice(0, 40)}`);
  const last = lines.at(-1) || "";
  if (capped) problems.push("stopped at the length cap");
  else if (!END.test(last) && !LIST_ITEM.test(last)) problems.push("cut off mid-sentence");
  return { ok: !problems.length, problems, unknown };
}
