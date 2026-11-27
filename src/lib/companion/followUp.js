/* v8 groundwork (A5, not in the app yet): follow-up search.

   v8 plan: a follow-up ("is it serious?", "what about her food?") "searches with the previous message plus this one,
   and re-sends last turn's passage". The first half is the app's own queryText (knowledge.js), which already joins a
   follow-up to the question before it. This adds the second half: the passages the last answer was built from are
   sent again, first, so the follow-up is answered from the same passage when it still applies (the automatic check
   "the passage used was re-sent from the last turn or found by the combined search").

   Only for the same pet (user's decision 2026-11-27): each answer records the pet it was about (`petId`); if the pet
   selected now isn't that pet, or the answer doesn't say, nothing is re-sent. Otherwise an owner who asked about the
   dog and switched to the cat would get the dog's passages in the cat's chat. The animal filter, once the passages are
   tagged, also applies to re-sent passages: passagesToSend's `allow` is applied to them as to the search results.

     followUpPlan(messages, { pet }) → { query, follows, carryIds }
     passagesToSend(index, carryIds, found, max, { allow }) → entries to send: carried ones first, then the search
                                                              results, without repeats, only those `allow` keeps */
import { leansBack, queryText } from "../knowledge";
import { SOURCES } from "../prompt";

const idOf = (e) => e.of || e.id;
const lastAnswer = (messages) => [...messages].reverse().find((m) => m.role === "assistant" && !m.error);

/* The passages the latest answer used: its credited sources (an AI answer), or the checked answer it showed. */
export function lastSentIds(messages) {
  const last = lastAnswer(messages);
  if (!last) return [];
  const ids = last.sources?.length ? last.sources.map((s) => s.id) : last.match?.id ? [last.match.id] : [];
  return [...new Set(ids.filter(Boolean))];
}

/* The latest answer was about the pet selected now (a chat about pets in general has no pet: null = null). An answer
   that doesn't record its pet counts as a different one, so nothing is carried over by mistake. */
export function samePetAsLastAnswer(messages, pet) {
  const last = lastAnswer(messages);
  return !!last && "petId" in last && (last.petId ?? null) === (pet?.id ?? null);
}

export function followUpPlan(messages, { pet = null } = {}) {
  const owner = messages.filter((m) => m.role === "user" && !m.error);
  const follows = owner.length > 1 && leansBack(owner.at(-1).content);
  const carry = follows && samePetAsLastAnswer(messages, pet);
  return { query: queryText(messages), follows, carryIds: carry ? lastSentIds(messages) : [] };
}

export function passagesToSend(index, carryIds, found, max = SOURCES + 1, { allow = () => true } = {}) {
  const byId = new Map(index.entries.filter((e) => !e.of).map((e) => [e.id, e]));
  const out = [], seen = new Set();
  for (const e of [...carryIds.map((id) => byId.get(id)).filter(Boolean), ...found]) {
    if (seen.has(idOf(e)) || !allow(e)) continue;
    seen.add(idOf(e));
    out.push(e);
    if (out.length >= max) break;
  }
  return out;
}
