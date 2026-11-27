/* How much of an answer is copied from a passage, measured on 5-word runs (lower-case words, punctuation ignored).

   copiedShare(answer, passage)  share of the ANSWER's runs found in the passage. 0.9+ was the "pasted" test until
                                 2026-11-27 (v6: 81% of shown benchmark answers). It can't tell a good answer made of
                                 whole passage sentences (v8's aim) from a pasted passage: both score 1.
   passageShare(answer, passage) share of the PASSAGE's runs found in the answer. 0.9+ is the copy test from 2026-11-27
                                 (v8 plan, step A1): "the answer contains 90%+ of the passage".

   passageBody(text, kind) is the passage as the model was sent it (prompt.js sourcesFor, already cut to its word
   limit), without the lines an answer wouldn't repeat: a checked answer's "Q: ..." line, a CDC/FDA passage's heading. */
export const COPY_RUN = 5;
export const COPY_LIMIT = 0.9;

export const runsOf = (t, n = COPY_RUN) => {
  const w = (t || "").toLowerCase().match(/[a-z0-9']+/g) || [];
  return w.slice(0, Math.max(0, w.length - n + 1)).map((_, i) => w.slice(i, i + n).join(" "));
};

const share = (part, whole) => {
  const have = new Set(runsOf(whole)), runs = runsOf(part);
  return runs.length ? runs.filter((r) => have.has(r)).length / runs.length : 0;
};
export const copiedShare = (answer, passage) => share(answer, passage);
export const passageShare = (answer, passage) => share(passage, answer);

export function passageBody(text, kind) {
  if (/^Q: [^\n]*\nA: /.test(text)) return text.slice(text.indexOf("\nA: ") + 4);
  if (kind === "gov") return text.slice(text.indexOf("\n") + 1);
  return text;
}
