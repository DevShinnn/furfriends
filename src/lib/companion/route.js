/* v8 groundwork (A5, not in the app yet): what the app does with an owner's message (the plan's "Chat handling").

     routeMessage(messages, { pets, pet })
       messages  the chat so far, [{ role, content, sources?, match?, petId? }], the latest owner message last
       pets      the owner's pets; pet: the pet selected in the chat (or null)
     → { kind, chat: [chat line types], search, carry, offTopicIfNothingFound, grieving, show: { profile, vetList } }

   | Owner says                                   | kind      | chat lines         | search                          |
   | "hi", "thanks", "who are you?"               | greeting / thanks / who | that type | no                        |
   | several pets and none selected               | whichPet  | whichPet           | no                              |
   | the pet has died ("my dog died last night")  | grief     | grief              | yes: urgent lines if a passage applies |
   | panic ("my dog is dying", "not breathing", "collapsed") | comfort | comfort  | yes: urgent lines if a passage applies |
   | a vague worry ("she's acting weird")         | clarify   | clarify            | no                              |
   | a follow-up ("is it serious?")               | followUp  | —                  | yes, with the previous message; last turn's passages re-sent if the pet is the same (followUp.js) |
   | a health question                            | health    | —                  | yes                             |
   Out of scope is decided after the search: nothing found and no pet or health word in the message
   (offTopicIfNothingFound) → outOfScope line; nothing found otherwise → noAnswer line (reply rule 4).

   Grief only when the owner says the pet HAS died. "Dying", "not breathing", "collapsed", "is he dead?" are panic, so
   the urgent lines still come (user's decision 2026-11-27). "Should I put her down?" is a question, not grief.
   Grief is about one pet (user's decision, later the same day): the selected pet. "My neighbour's dog died", "my last
   cat died", another of the owner's pets by name, or "my dog" in a cat's chat is not grief for this pet: the message
   is answered as usual ("My neighbour's dog died after eating chocolate. Bantay ate some too" gets the chocolate
   urgent lines). Once the owner has said this pet died, for the rest of its conversation (messages about this pet:
   `petId`, or no petId in a one-pet chat): `grieving` is set, so no chat line that asks how the pet is (chatLines.js
   afterLoss), no profile line and no vet-list offer (show.profile, show.vetList are false). A grief message that also
   asks something is still searched and answered ("Mochi died last night. Could it have been the lilies?"). */
import { ABOUT, GREETING, SYMPTOM, THANKS, leansBack, withEnglish } from "../knowledge";
import { samePetAsLastAnswer } from "./followUp";

const DIED = /\b(died|has died|have died|passed away|passed on|is dead|was put (down|to sleep)|put (him|her|them|it) (down|to sleep)|(was|got) euthani[sz]ed|euthani[sz]ed (him|her|it|them)|namatay|patay na)\b/gi;
// Words before "put her down" that make it a question or a plan, not something that happened.
const NOT_HAPPENED = /\b(should|shall|can|could|would|will|when|if|whether|before|thinking (about|of)|considering|decid\w*|time to|(going|want|wants|need|needs|have|has|planning) to|afraid|scared|worried)\b[^.!?]{0,30}$/i;
const PANIC = /\b(help+ ?!|please help|emergency|dying|is (he|she|it|my \w+) dead|not breathing|stopped breathing|can'?t breathe|collaps\w*|unconscious|not moving|won'?t wake up|hurry|asap|tulong|saklolo)\b/i;
const VAGUE = /\b(acting (weird|strange|odd|off|funny|different)|not (himself|herself|itself|acting right)|something('?s| is) (wrong|off)|seems? (off|weird|strange|different)|(i'?m|im) worried about (him|her|it|my \w+)|parang may mali|kakaiba)\b/i;
// Pet and health words: a message with none of them, about which nothing was found, is out of scope.
const PET_OR_HEALTH = /\b(dogs?|pupp(y|ies)|cats?|kittens?|pets?|aso|pusa|vets?|eat\w*|food|drink\w*|water|poop|pee|walk\w*|sleep\w*|play\w*|fur|skin|ears?|eyes?|paws?|teeth|nails?|weight|vaccin\w*|deworm\w*|fleas?|ticks?|worms?|spay\w*|neuter\w*|sick|ill|hurt\w*|pain|bleed\w*|injur\w*|swallow\w*|ate|poison\w*)\b/i;

// Whose death: someone else's animal, or an earlier pet, isn't this pet's.
const SOMEONE_ELSES = /\b(neighbou?r'?s?|friend'?s?|sister'?s?|brother'?s?|mom'?s|mother'?s|dad'?s|father'?s|cousin'?s?|aunt'?s?|uncle'?s?|lola'?s|someone'?s|(his|her|their) (dog|cat|pet|puppy|kitten)|a stray|another|my (last|old|previous|former|other|first|late|childhood)|our (last|old|previous|former|other|first|late))\b/i;
const DOG_WORD = /\b(dogs?|pupp(y|ies)|aso|tuta)\b/i, CAT_WORD = /\b(cats?|kittens?|pusa|kuting)\b/i;

/* Each place the owner says an animal has died (not "is dying", not "should I put her down?"): the words before it in
   its sentence. */
function deaths(text) {
  const out = [];
  for (const m of (text || "").matchAll(DIED)) {
    const before = text.slice(0, m.index);
    if (NOT_HAPPENED.test(before.slice(-50))) continue;
    out.push(before.slice(Math.max(before.lastIndexOf("."), before.lastIndexOf("!"), before.lastIndexOf("?")) + 1));
  }
  return out;
}

/* The owner says an animal has died (any animal). */
export const saysDied = (text) => deaths(text).length > 0;

/* The owner says THIS pet has died: not someone else's animal, not an earlier pet, not another of the owner's pets, and
   not an animal of the other species. In a chat about pets in general (no pet), any death of their own pet counts. */
const names = (name) => new RegExp(`\\b${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
export function saysPetDied(text, pet = null, pets = []) {
  const others = pets.filter((p) => p.id !== pet?.id && p.name).map((p) => names(p.name));
  const species = (pet?.species || "").toLowerCase();
  return deaths(text).some((clause) => {
    if (SOMEONE_ELSES.test(clause)) return false;
    const lower = clause.toLowerCase();
    if (others.some((re) => re.test(lower))) return false;
    if (pet?.name && names(pet.name).test(lower)) return true;
    if (species === "cat" && DOG_WORD.test(clause) && !CAT_WORD.test(clause)) return false;
    if (species === "dog" && CAT_WORD.test(clause) && !DOG_WORD.test(clause)) return false;
    return true;
  });
}

/* Owner messages about the pet selected now: those that record it (petId), or that record none (a one-pet chat). */
const aboutThisPet = (m, pet) => !("petId" in m) || (m.petId ?? null) === (pet?.id ?? null);

export function routeMessage(messages, { pets = [], pet = null } = {}) {
  const owner = messages.filter((m) => m.role === "user" && !m.error);
  const text = (owner.at(-1)?.content || "").trim();
  const grieving = owner.some((m) => aboutThisPet(m, pet) && saysPetDied(m.content, pet, pets));
  const route = (kind, chat = [], search = false, extra = {}) => ({ kind, chat, search, carry: false, offTopicIfNothingFound: false,
    grieving, show: { profile: !grieving, vetList: !grieving }, ...extra });
  if (GREETING.test(text)) return route("greeting", ["greeting"]);
  if (THANKS.test(text)) return route("thanks", ["thanks"]);
  if (ABOUT.test(text)) return route("who", ["who"]);
  if (!pet && pets.length > 1) return route("whichPet", ["whichPet"]);
  if (saysPetDied(text, pet, pets)) return route("grief", ["grief"], true);
  if (PANIC.test(text)) return route("comfort", ["comfort"], true);
  if (VAGUE.test(text) && !SYMPTOM.test(text)) return route("clarify", ["clarify"]);
  if (owner.length > 1 && leansBack(text)) return route("followUp", [], true, { carry: samePetAsLastAnswer(messages, pet) });
  const offTopic = !PET_OR_HEALTH.test(withEnglish(text)) && !SYMPTOM.test(text);
  return route("health", [], true, { offTopicIfNothingFound: offTopic });
}
