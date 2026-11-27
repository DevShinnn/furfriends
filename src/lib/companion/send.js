/* v8 groundwork (A5, not in the app yet): what is sent, for the baseline and for v8 (user's decisions 2026-11-27).

   The app sends the model each passage cut at SOURCE_WORDS (160) words, mid-sentence, with " …" (prompt.js
   sourcesFor). 21 library passages are cut, and nothing after the cut can be used: an urgent line there would be lost
   (reply rule 3), and the urgent-line check couldn't tell, because the line was never sent. So for v8 and the baseline:
     - fullSource(entry): the whole passage. The baseline scores whole passages: it has no model input to keep short.
     - modelSource(entry, maxWords): for the model. Cut at the last whole sentence that fits (the "Q:" line counts),
       never mid-sentence; then every urgent sentence after the cut is added anyway, with what it needs (a list item's
       header, the sentence before a "This ..."). First-aid guides are never cut, as now.
   The live app (v6) keeps prompt.js sourcesFor as it is: v6 was trained on that format. v8's training data must be
   built with modelSource (ai-server/prompting.py has to match it in phase B).

   Urgent sentences (reply rule 3, "matched by a keyword list"): URGENT below. */
import { SOURCE_WORDS, sourceOf } from "../prompt";
import { passageUnits } from "./sentences";
import { passageLines } from "./reply";

export const URGENT = /\b(vet now|clinic now|hospital now|go now|now if|right away|immediately|straight away|emergency|24-hour|urgent(ly)?|as soon as (possible|you can)|can be fatal|life-threatening|within (an hour|a few hours|hours|24 hours|a day))\b/i;
export const isUrgent = (text) => URGENT.test(text);

const words = (t) => (t.match(/\S+/g) || []).length;

export const fullSource = (entry) => sourceOf(entry);

export function modelSource(entry, maxWords = SOURCE_WORDS) {
  const s = sourceOf(entry);
  if (entry.kind === "guide") return s;
  const q = /^Q: [^\n]*\nA: /.test(s.text) ? s.text.slice(0, s.text.indexOf("\nA: ") + 4) : "";
  const units = passageUnits(s.text.slice(q.length));
  let n = words(q);
  const keep = [];
  for (const u of units) {
    if (keep.length && n + words(u.text) > maxWords) break;   // the first sentence is always kept
    n += words(u.text);
    keep.push(u.i);
  }
  if (keep.length === units.length) return s;
  const last = keep.at(-1);
  const urgent = units.filter((u) => u.i > last && isUrgent(u.text)).map((u) => u.i);
  const text = q + passageLines(units, [...keep, ...urgent], { blocks: true }).join("\n");
  return { ...s, text, cut: { sentencesKept: keep.length, sentences: units.length, urgentAdded: urgent } };
}
