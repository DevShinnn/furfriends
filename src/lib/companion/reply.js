/* v8 groundwork (A5, not in the app yet): the reply builder, for the baseline and for v8 alike.

   The baseline (or v8, by numbers) picks passage sentences; code builds the reply:
     chat lines → profile lines → for each passage, the picked sentences WITH what they need (sentences.js
     passageUnits: a list item's header, the sentence before a "This/These/That ...") in passage order → next-step
     lines. One line per unit, joined by line breaks, never spaces (544 library units have no full stop); a list item
     keeps its "- " / "1." marker so the chat shows it as a list (Assistant.jsx Reply). Units of the same passage line
     stay on one line.

     withContext(units, picked)          → the picked unit indices plus everything they need, in passage order
     passageLines(units, picked)         → the lines for those units
     buildReply({ chat, profile, passages: [{ text, picks }], next }) → the reply text */
import { isListHeader, passageUnits } from "./sentences";

export function withContext(units, picked) {
  const all = new Set();
  const take = (i) => { if (!units[i] || all.has(i)) return; all.add(i); units[i].needs.forEach((j) => all.add(j)); };
  picked.forEach(take);
  // A list header ending in ":" never stands alone (A5 fix, 2026-11-28, Decisions 20): when none of its items was
  // picked, all of them come with it. Bringing them, not leaving the header out, keeps an urgent header's signs (rule 3).
  for (const i of [...all]) {
    const items = units[i].items || [];
    if (items.length && !items.some((j) => all.has(j))) items.forEach(take);
  }
  // A ":" line that ends the passage has no items to bring (gov-52 ends "...keep your pet safe:"): it's left out.
  const last = units.length - 1;
  if (all.has(last) && isListHeader(units[last].text) && !units[last].items.length) all.delete(last);
  return [...all].sort((a, b) => a - b);
}

export function passageLines(units, picked, { blocks = false } = {}) {
  const lines = [];
  let lastLine = null, lastBlock = null;
  for (const i of withContext(units, picked)) {
    const u = units[i];
    if (u.line === lastLine) { lines[lines.length - 1] += ` ${u.text}`; continue; }
    if (blocks && lastBlock !== null && u.block !== lastBlock) lines.push("");   // keep the passage's blank lines
    lines.push(u.marker ? `${u.marker} ${u.text}` : u.text);
    lastLine = u.line;
    lastBlock = u.block;
  }
  return lines;
}

export function buildReply({ chat = [], profile = [], passages = [], next = [] } = {}) {
  const parts = [...chat, ...profile];
  for (const p of passages) parts.push(...passageLines(passageUnits(p.text), p.picks || []));
  parts.push(...next);
  return parts.filter(Boolean).join("\n");
}
