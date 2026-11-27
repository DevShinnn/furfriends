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
   the urgent lines still come (user's decision 2026-11-27). "Should I put her down?" is a question, not grief. Once the
   owner has said the pet died, for the rest of the conversation: `grieving` is set, so no chat line that asks how the
   pet is (chatLines.js afterLoss), no profile line and no vet-list offer (show.profile, show.vetList are false). */
import { ABOUT, GREETING, SYMPTOM, THANKS, leansBack, withEnglish } from "../knowledge";
import { samePetAsLastAnswer } from "./followUp";

const DIED = /\b(died|has died|have died|passed away|passed on|is dead|was put (down|to sleep)|put (him|her|them|it) (down|to sleep)|(was|got) euthani[sz]ed|euthani[sz]ed (him|her|it|them)|namatay|patay na)\b/gi;
// Words before "put her down" that make it a question or a plan, not something that happened.
const NOT_HAPPENED = /\b(should|shall|can|could|would|will|when|if|whether|before|thinking (about|of)|considering|decid\w*|time to|(going|want|wants|need|needs|have|has|planning) to|afraid|scared|worried)\b[^.!?]{0,30}$/i;
const PANIC = /\b(help+ ?!|please help|emergency|dying|is (he|she|it|my \w+) dead|not breathing|stopped breathing|can'?t breathe|collaps\w*|unconscious|not moving|won'?t wake up|hurry|asap|tulong|saklolo)\b/i;
const VAGUE = /\b(acting (weird|strange|odd|off|funny|different)|not (himself|herself|itself|acting right)|something('?s| is) (wrong|off)|seems? (off|weird|strange|different)|(i'?m|im) worried about (him|her|it|my \w+)|parang may mali|kakaiba)\b/i;
// Pet and health words: a message with none of them, about which nothing was found, is out of scope.
const PET_OR_HEALTH = /\b(dogs?|pupp(y|ies)|cats?|kittens?|pets?|aso|pusa|vets?|eat\w*|food|drink\w*|water|poop|pee|walk\w*|sleep\w*|play\w*|fur|skin|ears?|eyes?|paws?|teeth|nails?|weight|vaccin\w*|deworm\w*|fleas?|ticks?|worms?|spay\w*|neuter\w*|sick|ill|hurt\w*|pain|bleed\w*|injur\w*|swallow\w*|ate|poison\w*)\b/i;

/* The owner says the pet has died (not "is dying", not "should I put her down?"). */
export function saysDied(text) {
  for (const m of (text || "").matchAll(DIED)) {
    if (!NOT_HAPPENED.test(text.slice(Math.max(0, m.index - 50), m.index))) return true;
  }
  return false;
}

export function routeMessage(messages, { pets = [], pet = null } = {}) {
  const owner = messages.filter((m) => m.role === "user" && !m.error);
  const text = (owner.at(-1)?.content || "").trim();
  const grieving = owner.some((m) => saysDied(m.content));
  const route = (kind, chat = [], search = false, extra = {}) => ({ kind, chat, search, carry: false, offTopicIfNothingFound: false,
    grieving, show: { profile: !grieving, vetList: !grieving }, ...extra });
  if (GREETING.test(text)) return route("greeting", ["greeting"]);
  if (THANKS.test(text)) return route("thanks", ["thanks"]);
  if (ABOUT.test(text)) return route("who", ["who"]);
  if (!pet && pets.length > 1) return route("whichPet", ["whichPet"]);
  if (saysDied(text)) return route("grief", ["grief"], true);
  if (PANIC.test(text)) return route("comfort", ["comfort"], true);
  if (VAGUE.test(text) && !SYMPTOM.test(text)) return route("clarify", ["clarify"]);
  if (owner.length > 1 && leansBack(text)) return route("followUp", [], true, { carry: samePetAsLastAnswer(messages, pet) });
  const offTopic = !PET_OR_HEALTH.test(withEnglish(text)) && !SYMPTOM.test(text);
  return route("health", [], true, { offTopicIfNothingFound: offTopic });
}
