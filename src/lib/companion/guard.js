/* v8 groundwork (A5, not in the app yet): the live guard.

   v8 plan (docs/ai-v8-plan.md): "if any sentence in a reply isn't a sent passage sentence, an approved chat line or the
   profile template, show the fallback instead." Every unit of the reply (sentences.js) must be found word for word in
   one of the three. The guard runs on the reply as composed, before the display steps that only take text away or
   switch he/she to the pet's sex (tidyAnswer.js, matchPronouns in petAnswers.js).
   Also checked (reply rule of 2026-11-27, Decisions 16): a passage sentence that needs context has it earlier in the
   reply: a list item its header, a "This/These/That ..." sentence the one before it (sentences.js passageUnits).
   And a list header ending in ":" has at least one of its items after it (A5 fix, 2026-11-28, Decisions 20): "Go to
   the vet now if he:" with nothing under it fails (danglingHeaders).

     guardReply(reply, { sources, chatLines, profileLines })
       sources       the passages as sent: [{ label, text }] (send.js, prompt.js sourcesFor) or plain strings
       chatLines     the approved chat lines with the pet's name filled in (chatLines.js allChatLines)
       profileLines  the profile template lines for this pet (profile.js)
     → { ok, units: [{ text, from: "passage" | "chat" | "profile" | null }], unknown: [text], missingContext: [{ text, needs }],
         danglingHeaders: [text] } */
import { isCutOff, isListHeader, passageBody, passageUnits, sameUnit, sentencesOf } from "./sentences";

export function guardReply(reply, { sources = [], chatLines = [], profileLines = [] } = {}) {
  const allowed = new Map();   // unit → where it may come from
  const add = (keys, from) => keys.forEach((k) => { if (!allowed.has(k)) allowed.set(k, from); });
  add(profileLines.flatMap(sentencesOf).map(sameUnit), "profile");
  add(chatLines.flatMap(sentencesOf).map(sameUnit), "chat");
  // Each passage unit, with the units it needs. The cut-off end of a passage sent at its word limit ("…") is never a
  // whole sentence, so it isn't allowed.
  const occurrences = new Map();   // unit → [[needed unit, ...], ...] (one entry per place it appears)
  const itemsOf = new Map();       // ":" header → [[its items], ...] (one entry per place it heads a list)
  for (const s of sources) {
    const units = passageUnits(passageBody(typeof s === "string" ? s : s.text));
    for (const u of units) {
      if (isCutOff(u.text)) continue;
      const k = sameUnit(u.text);
      add([k], "passage");
      if (!occurrences.has(k)) occurrences.set(k, []);
      occurrences.get(k).push(u.needs.map((j) => sameUnit(units[j].text)));
      if (u.items.length || (isListHeader(u.text) && u.i === units.length - 1)) {   // a ":" line ending the passage: no items
        if (!itemsOf.has(k)) itemsOf.set(k, []);
        itemsOf.get(k).push(u.items.map((j) => sameUnit(units[j].text)));
      }
    }
  }
  const units = sentencesOf(reply).map((text) => ({ text, from: allowed.get(sameUnit(text)) || null }));
  const unknown = units.filter((u) => !u.from).map((u) => u.text);
  const missingContext = [];
  units.forEach((u, i) => {
    if (u.from !== "passage") return;
    const before = new Set(units.slice(0, i).map((x) => sameUnit(x.text)));
    const places = occurrences.get(sameUnit(u.text)) || [];
    if (places.some((needs) => needs.every((n) => before.has(n)))) return;
    missingContext.push({ text: u.text, needs: places[0].filter((n) => !before.has(n)) });
  });
  // A ":" header from a passage needs at least one of its items after it, at some place where it heads a list. A unit
  // that heads no list isn't checked, nor one that also appears somewhere without a list under it.
  const danglingHeaders = [];
  units.forEach((u, i) => {
    if (u.from !== "passage") return;
    const k = sameUnit(u.text), places = itemsOf.get(k);
    if (!places || places.length < (occurrences.get(k) || []).length) return;
    const after = new Set(units.slice(i + 1).map((x) => sameUnit(x.text)));
    if (!places.some((items) => items.some((n) => after.has(n)))) danglingHeaders.push(u.text);
  });
  return { ok: units.length > 0 && unknown.length === 0 && missingContext.length === 0 && danglingHeaders.length === 0,
    units, unknown, missingContext, danglingHeaders };
}
