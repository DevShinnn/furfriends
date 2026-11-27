/* v8 groundwork (A5, not in the app yet): follow-up search.

   v8 plan: a follow-up ("is it serious?", "what about her food?") "searches with the previous message plus this one,
   and re-sends last turn's passage". The first half is the app's own queryText (knowledge.js), which already joins a
   follow-up to the question before it. This adds the second half: the passages the last answer was built from are
   sent again, first, so the follow-up is answered from the same passage when it still applies (the automatic check
   "the passage used was re-sent from the last turn or found by the combined search").

     followUpPlan(messages) → { query, follows, carryIds }
     passagesToSend(index, carryIds, found, max) → entries to send: carried ones first, then the search results,
                                                    without repeats, at most `max` */
import { leansBack, queryText } from "../knowledge";
import { SOURCES } from "../prompt";

const idOf = (e) => e.of || e.id;

/* The passages the latest answer used: its credited sources (an AI answer), or the checked answer it showed. */
export function lastSentIds(messages) {
  const last = [...messages].reverse().find((m) => m.role === "assistant" && !m.error);
  if (!last) return [];
  const ids = last.sources?.length ? last.sources.map((s) => s.id) : last.match?.id ? [last.match.id] : [];
  return [...new Set(ids.filter(Boolean))];
}

export function followUpPlan(messages) {
  const owner = messages.filter((m) => m.role === "user" && !m.error);
  const follows = owner.length > 1 && leansBack(owner.at(-1).content);
  return { query: queryText(messages), follows, carryIds: follows ? lastSentIds(messages) : [] };
}

export function passagesToSend(index, carryIds, found, max = SOURCES + 1) {
  const byId = new Map(index.entries.filter((e) => !e.of).map((e) => [e.id, e]));
  const out = [], seen = new Set();
  for (const e of [...carryIds.map((id) => byId.get(id)).filter(Boolean), ...found]) {
    if (seen.has(idOf(e))) continue;
    seen.add(idOf(e));
    out.push(e);
    if (out.length >= max) break;
  }
  return out;
}
