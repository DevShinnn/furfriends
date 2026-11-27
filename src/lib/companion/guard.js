/* v8 groundwork (A5, not in the app yet): the live guard.

   v8 plan (docs/ai-v8-plan.md): "if any sentence in a reply isn't a sent passage sentence, an approved chat line or the
   profile template, show the fallback instead." Every unit of the reply (sentences.js) must be found word for word in
   one of the three. The guard runs on the reply as composed, before the display steps that only take text away or
   switch he/she to the pet's sex (tidyAnswer.js, matchPronouns in petAnswers.js).

     guardReply(reply, { sources, chatLines, profileLines })
       sources       the passages as sent: [{ label, text }] (prompt.js sourcesFor) or plain strings
       chatLines     the approved chat lines with the pet's name filled in (chatLines.js fill)
       profileLines  the profile template lines for this pet (profile.js)
     → { ok, units: [{ text, from: "passage" | "chat" | "profile" | null }], unknown: [text] } */
import { isCutOff, passageBody, sameUnit, sentencesOf } from "./sentences";

export function guardReply(reply, { sources = [], chatLines = [], profileLines = [] } = {}) {
  const allowed = new Map();
  // The cut-off end of a passage sent at its word limit ("... " + "…") is never a whole sentence, so it isn't allowed.
  const add = (texts, from) => texts.forEach((t) => sentencesOf(t).filter((u) => !isCutOff(u))
    .forEach((u) => { if (!allowed.has(sameUnit(u))) allowed.set(sameUnit(u), from); }));
  add(profileLines, "profile");
  add(chatLines, "chat");
  add(sources.map((s) => passageBody(typeof s === "string" ? s : s.text)), "passage");
  const units = sentencesOf(reply).map((text) => ({ text, from: allowed.get(sameUnit(text)) || null }));
  const unknown = units.filter((u) => !u.from).map((u) => u.text);
  return { ok: units.length > 0 && unknown.length === 0, units, unknown };
}
