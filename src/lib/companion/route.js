/* v8 groundwork (A5, not in the app yet): what the app does with an owner's message (the plan's "Chat handling").

     routeMessage(messages, { pets, pet })
       messages  the chat so far, [{ role, content, sources?, match? }], the latest owner message last
       pets      the owner's pets; pet: the pet selected in the chat (or null)
     → { kind, chat: [chat line types], search: bool, carry: bool, offTopicIfNothingFound: bool }

   | Owner says                                   | kind      | chat lines         | search                          |
   | "hi", "thanks", "who are you?"               | greeting / thanks / who | that type | no                        |
   | several pets and none selected               | whichPet  | whichPet           | no                              |
   | a vague worry ("she's acting weird")         | clarify   | clarify            | no                              |
   | grief ("my dog died")                        | grief     | grief              | yes: urgent lines if a passage applies |
   | panic ("help! my cat can't breathe")         | comfort   | comfort            | yes: urgent lines if a passage applies |
   | a follow-up ("is it serious?")               | followUp  | —                  | yes, with the previous message, and last turn's passages re-sent (followUp.js) |
   | a health question                            | health    | —                  | yes                             |
   Out of scope is decided after the search: nothing found and no pet or health word in the message
   (offTopicIfNothingFound) → outOfScope line; nothing found otherwise → noAnswer line (reply rule 4). */
import { ABOUT, GREETING, SYMPTOM, THANKS, leansBack, withEnglish } from "../knowledge";

const GRIEF = /\b(died|has died|passed away|passed on|put (him|her|them|it) (down|to sleep)|was put (down|to sleep)|euthani[sz]ed|namatay|patay na)\b/i;
const PANIC = /\b(help+ ?!|please help|emergency|dying|is (he|she|it) dying|not breathing|can'?t breathe|hurry|asap|tulong|saklolo)\b/i;
const VAGUE = /\b(acting (weird|strange|odd|off|funny|different)|not (himself|herself|itself|acting right)|something('?s| is) (wrong|off)|seems? (off|weird|strange|different)|(i'?m|im) worried about (him|her|it|my \w+)|parang may mali|kakaiba)\b/i;
// Pet and health words: a message with none of them, about which nothing was found, is out of scope.
const PET_OR_HEALTH = /\b(dogs?|pupp(y|ies)|cats?|kittens?|pets?|aso|pusa|vets?|eat\w*|food|drink\w*|water|poop|pee|walk\w*|sleep\w*|play\w*|fur|skin|ears?|eyes?|paws?|teeth|nails?|weight|vaccin\w*|deworm\w*|fleas?|ticks?|worms?|spay\w*|neuter\w*|sick|ill|hurt\w*|pain|bleed\w*|injur\w*|swallow\w*|ate|poison\w*)\b/i;

export function routeMessage(messages, { pets = [], pet = null } = {}) {
  const owner = messages.filter((m) => m.role === "user" && !m.error);
  const text = (owner.at(-1)?.content || "").trim();
  const route = (kind, chat = [], search = false, extra = {}) => ({ kind, chat, search, carry: false, offTopicIfNothingFound: false, ...extra });
  if (GREETING.test(text)) return route("greeting", ["greeting"]);
  if (THANKS.test(text)) return route("thanks", ["thanks"]);
  if (ABOUT.test(text)) return route("who", ["who"]);
  if (!pet && pets.length > 1) return route("whichPet", ["whichPet"]);
  if (GRIEF.test(text)) return route("grief", ["grief"], true);
  if (PANIC.test(text)) return route("comfort", ["comfort"], true);
  if (VAGUE.test(text) && !SYMPTOM.test(text)) return route("clarify", ["clarify"]);
  const offTopic = !PET_OR_HEALTH.test(withEnglish(text)) && !SYMPTOM.test(text);
  if (owner.length > 1 && leansBack(text)) return route("followUp", [], true, { carry: true, offTopicIfNothingFound: false });
  return route("health", [], true, { offTopicIfNothingFound: offTopic });
}
