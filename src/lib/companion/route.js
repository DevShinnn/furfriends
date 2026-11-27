/* v8 groundwork (A5, not in the app yet): what the app does with an owner's message (the plan's "Chat handling").

     routeMessage(messages, { pets, pet })
       messages  the chat so far, [{ role, content, sources?, match?, petId? }], the latest owner message last
       pets      the owner's pets; pet: the pet selected in the chat (or null)
     → { kind, chat: [chat line types], search, urgentOnly, carry, offTopicIfNothingFound, grieving, griefFor,
         show: { profile, vetList } }

   | Owner says                                   | kind      | chat lines         | search                          |
   | "hi", "thanks", "who are you?"               | greeting / thanks / who | that type | no                        |
   | one of their pets has died ("my dog died last night", "Bantay passed away") | grief | grief, with that pet's name (griefFor) | yes: urgent lines if a passage applies |
   | another animal died, and nothing else is asked ("My neighbour's dog died.") | griefOther | griefOther (names no pet) | no |
   | several pets and none selected               | whichPet  | whichPet           | no                              |
   | panic ("my dog is dying", "not breathing", "collapsed") | comfort | comfort  | yes: urgent lines if a passage applies |
   | a vague worry ("she's acting weird")         | clarify   | clarify            | no                              |
   | a follow-up ("is it serious?")               | followUp  | —                  | yes, with the previous message; last turn's passages re-sent if the pet is the same (followUp.js) |
   | a health question                            | health    | —                  | yes                             |
   Out of scope is decided after the search: nothing found and no pet or health word in the message
   (offTopicIfNothingFound) → outOfScope line; nothing found otherwise → noAnswer line (reply rule 4).
   urgentOnly (a grief message that asks nothing more): found passages give only their urgent lines, and when nothing
   is found no noAnswer or outOfScope line is added. A death message always gets a kind reply (user's decision,
   2026-11-27).

   Grief only when the owner says a pet HAS died. "Dying", "not breathing", "collapsed", "is he dead?" are panic, so
   the urgent lines still come (user's decision 2026-11-27). "Should I put her down?" is a question, not grief.
   Whose death (user's decisions, later the same day):
   - The selected pet, or another of the owner's pets by name ("Bantay passed away" while Mochi is selected): grief,
     with that pet's name in the grief line (griefFor). Grief mode belongs to the pet that died. In its own chat, for the
     rest of the conversation (messages record `petId`; no petId means the chat's own pet), `grieving` is set: no chat
     line that asks how the pet is (chatLines.js afterLoss), no profile line and no vet-list offer (show.profile,
     show.vetList are false). The chat where it was said keeps working as usual for its own pet. In the chat about
     pets in general, any loss of the owner's own pet sets `grieving`.
   - Someone else's animal ("my neighbour's dog"), an earlier pet ("my last cat"), or "my dog" in a cat's chat: not
     grief for any of the owner's pets. If the message asks nothing more, it gets a griefOther line, which names no pet.
     If it asks something, or says something about the health of the owner's own pet, it's answered as usual ("My
     neighbour's dog died after eating chocolate. Bantay ate some too." gets the chocolate urgent lines).
   A death message is handled before "which pet?": a grieving owner isn't asked to pick a pet first.
   A grief message that also asks something is still searched and answered ("Mochi died last night. Could it have been
   the lilies?"). */
import { ABOUT, GREETING, SYMPTOM, THANKS, leansBack, withEnglish } from "../knowledge";
import { samePetAsLastAnswer } from "./followUp";

const DIED = /\b(died|has died|have died|passed away|passed on|is dead|was put (down|to sleep)|put (him|her|them|it) (down|to sleep)|(was|got) euthani[sz]ed|euthani[sz]ed (him|her|it|them)|namatay|patay na)\b/gi;
// Words before "put her down" that make it a question or a plan, not something that happened.
const NOT_HAPPENED = /\b(should|shall|can|could|would|will|when|if|whether|before|thinking (about|of)|considering|decid\w*|time to|(going|want|wants|need|needs|have|has|planning) to|afraid|scared|worried)\b[^.!?]{0,30}$/i;
const PANIC = /\b(help+ ?!|please help|emergency|dying|is (he|she|it|my \w+) dead|not breathing|stopped breathing|can'?t breathe|collaps\w*|unconscious|not moving|won'?t wake up|hurry|asap|tulong|saklolo)\b/i;
const VAGUE = /\b(acting (weird|strange|odd|off|funny|different)|not (himself|herself|itself|acting right)|something('?s| is) (wrong|off)|seems? (off|weird|strange|different)|(i'?m|im) worried about (him|her|it|my \w+)|parang may mali|kakaiba)\b/i;
// Pet and health words: a message with none of them, about which nothing was found, is out of scope.
const PET_OR_HEALTH = /\b(dogs?|pupp(y|ies)|cats?|kittens?|pets?|aso|pusa|vets?|eat\w*|food|drink\w*|water|poop|pee|walk\w*|sleep\w*|play\w*|fur|skin|ears?|eyes?|paws?|teeth|nails?|weight|vaccin\w*|deworm\w*|fleas?|ticks?|worms?|spay\w*|neuter\w*|sick|ill|hurt\w*|pain|bleed\w*|injur\w*|swallow\w*|ate|poison\w*)\b/i;

// Whose death: someone else's animal, or an earlier pet, isn't one of the owner's pets.
const SOMEONE_ELSES = /\b(neighbou?r'?s?|friend'?s?|sister'?s?|brother'?s?|mom'?s|mother'?s|dad'?s|father'?s|cousin'?s?|aunt'?s?|uncle'?s?|lola'?s|someone'?s|(his|her|their) (dog|cat|pet|puppy|kitten)|a stray|another|my (last|old|previous|former|other|first|late|childhood)|our (last|old|previous|former|other|first|late)|kapitbahay|kaibigan|kapatid|pinsan|tita|tito|dati|asong gala|pusang gala|ligaw)\b/i;
const DOG_WORD = /\b(dogs?|pupp(y|ies)|aso|tuta)\b/i, CAT_WORD = /\b(cats?|kittens?|pusa|kuting)\b/i;

/* Each place the owner says an animal has died (not "is dying", not "should I put her down?"): the words before it in
   its sentence, which say whose animal it was. Tagalog says that after the verb ("namatay yung aso ng kapitbahay
   namin", our neighbour's dog died), so there the rest of the sentence is read too. */
function deaths(text) {
  const out = [];
  for (const m of (text || "").matchAll(DIED)) {
    const before = text.slice(0, m.index);
    if (NOT_HAPPENED.test(before.slice(-50))) continue;
    const after = /^(namatay|patay na)/i.test(m[0]) ? text.slice(m.index + m[0].length).split(/[.!?]/)[0] : "";
    out.push(before.slice(Math.max(before.lastIndexOf("."), before.lastIndexOf("!"), before.lastIndexOf("?")) + 1) + after);
  }
  return out;
}

/* The owner says an animal has died (any animal). */
export const saysDied = (text) => deaths(text).length > 0;

const names = (name) => new RegExp(`\\b${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
const OWN = "own";   // one of the owner's own pets, in a chat where no pet is selected

/* Whose death a clause is about: one of the owner's pets (named, or the selected pet: "my dog", "she"), OWN (their pet,
   in a chat with no pet selected), or null (someone else's animal, an earlier pet, an animal of the other species). */
function whoDied(clause, pet, pets) {
  const lower = clause.toLowerCase();
  const named = [pet, ...pets].find((p) => p?.name && names(p.name).test(lower));
  if (named) return named;
  if (SOMEONE_ELSES.test(clause)) return null;
  if (!pet) return OWN;
  const species = (pet.species || "").toLowerCase();
  if (species === "cat" && DOG_WORD.test(clause) && !CAT_WORD.test(clause)) return null;
  if (species === "dog" && CAT_WORD.test(clause) && !DOG_WORD.test(clause)) return null;
  return pet;
}
const isPet = (who, pet) => !!who && who !== OWN && who.id === pet?.id;

/* The owner says THIS pet has died: not someone else's animal, not an earlier pet, not another of the owner's pets, and
   not an animal of the other species. In a chat about pets in general (no pet), any death of their own pet counts. */
export function saysPetDied(text, pet = null, pets = []) {
  return deaths(text).some((clause) => { const who = whoDied(clause, pet, pets); return pet ? isPet(who, pet) : who === OWN; });
}

/* Besides saying an animal died, the message asks something, or says something about the health of the owner's own
   pets. "My neighbour's dog died." and "My neighbour's dog died. I'm so sad." don't; "...Bantay ate some too." and
   "How do I keep Mochi's kidneys healthy?" do. When one of the owner's pets died (`dead`), its own name, "my dog" and
   "he/she" are about the pet that died, so they don't count, but another pet's name or "my other dog" does. */
const QUESTION_START = /^\W*(how|what|why|when|where|which|who|can|could|should|would|will|is|are|was|does|do|did|may|might|paano|ano|bakit|kailan|saan|pwede|puwede|dapat|kailangan)\b/i;
const EXPOSED = /\b(ate|eat\w*|swallow\w*|chew\w*|lick\w*|drank|drink\w*|sniff\w*|touch\w*|play\w* with|exposed|bit|bitten|caught|sick|ill|poison\w*|kumain|nakakain)\b/i;
const MY_PET = /\b(my|our)\s+(other\s+|new\s+|younger\s+|older\s+)?(dogs?|cats?|pupp(y|ies)|kittens?|pets?|aso|pusa)\b|\b(he|she|him|her)\b/i;
const MY_OTHER_PET = /\b(my|our)\s+other\s+(dogs?|cats?|pupp(y|ies)|kittens?|pets?|aso|pusa)\b/i;
export function asksMore(text = "", pets = [], dead = null) {
  const own = (s) => (dead ? MY_OTHER_PET : MY_PET).test(s)
    || pets.some((p) => p.name && p.id !== dead?.id && names(p.name).test(s.toLowerCase()));
  return text.includes("?") || text.split(/(?<=[.!?])\s+/).map((s) => s.trim())
    .some((s) => QUESTION_START.test(s) || (own(s) && (EXPOSED.test(s) || SYMPTOM.test(s) || PANIC.test(s))));
}

/* Where the owner has said one of their pets died: the ids of those pets, and whether a loss of their own pet was said in
   the chat about pets in general. Each message is read in its own chat (`petId`; no petId means the chat's own pet). */
function losses(owner, pet, pets) {
  const dead = new Set();
  let general = false;
  for (const m of owner) {
    const chatPet = "petId" in m ? [pet, ...pets].find((p) => p && m.petId != null && p.id === m.petId) ?? null : pet;
    for (const clause of deaths(m.content)) {
      const who = whoDied(clause, chatPet, pets);
      if (who && who !== OWN) dead.add(who.id);
      if (who && !chatPet) general = true;
    }
  }
  return { dead, general };
}

export function routeMessage(messages, { pets = [], pet = null } = {}) {
  const owner = messages.filter((m) => m.role === "user" && !m.error);
  const text = (owner.at(-1)?.content || "").trim();
  const { dead, general } = losses(owner, pet, pets);
  const grieving = pet ? dead.has(pet.id) : general;
  const route = (kind, chat = [], search = false, extra = {}) => ({ kind, chat, search, urgentOnly: false, carry: false,
    offTopicIfNothingFound: false, grieving, griefFor: null, show: { profile: !grieving, vetList: !grieving }, ...extra });
  if (GREETING.test(text)) return route("greeting", ["greeting"]);
  if (THANKS.test(text)) return route("thanks", ["thanks"]);
  if (ABOUT.test(text)) return route("who", ["who"]);
  const died = deaths(text).map((clause) => whoDied(clause, pet, pets)).filter(Boolean);
  // The selected pet first, then another of the owner's pets by name, then their own pet in a chat with none selected.
  const lost = died.find((who) => isPet(who, pet)) || died.find((who) => who !== OWN) || died.find((who) => who === OWN);
  if (lost) {
    const griefFor = lost === OWN ? null : { id: lost.id, name: lost.name };
    // "My dog died after eating chocolate" asks nothing more: "my dog" is the pet that died (an unnamed one: {}).
    return route("grief", ["grief"], true, { griefFor, urgentOnly: !asksMore(text, pets, lost === OWN ? {} : lost) });
  }
  if (saysDied(text) && !asksMore(text, pets)) return route("griefOther", ["griefOther"]);
  if (!pet && pets.length > 1) return route("whichPet", ["whichPet"]);
  if (PANIC.test(text)) return route("comfort", ["comfort"], true);
  if (VAGUE.test(text) && !SYMPTOM.test(text)) return route("clarify", ["clarify"]);
  if (owner.length > 1 && leansBack(text)) return route("followUp", [], true, { carry: samePetAsLastAnswer(messages, pet) });
  const offTopic = !PET_OR_HEALTH.test(withEnglish(text)) && !SYMPTOM.test(text);
  return route("health", [], true, { offTopicIfNothingFound: offTopic });
}
