/* v8 groundwork (A5, not in the app yet): what the app does with an owner's message (the plan's "Chat handling").

     routeMessage(messages, { pets, pet })
       messages  the chat so far, [{ role, content, sources?, match?, petId? }], the latest owner message last
       pets      the owner's pets; pet: the pet selected in the chat (or null)
     → { kind, chat: [chat line types], search, about, urgentOnly, dropUrgent, otherPets, carry, offTopicIfNothingFound,
         grieving, griefFor, show: { profile, vetList } }

   | Owner says                                   | kind      | chat lines         | search                          |
   | "hi", "thanks", "who are you?"               | greeting / thanks / who | that type | no                        |
   | one of their pets has died ("my dog died last night", "Bantay passed away") | grief | grief, with that pet's name (griefFor) | yes (see urgent lines below) |
   | another animal died, and nothing else is asked ("My neighbour's dog died.") | griefOther | griefOther (names no pet) | no |
   | several pets and none selected, or a message naming two of them | whichPet | whichPet | no                      |
   | panic ("my dog is dying", "not breathing", "collapsed"), or doubt about a death ("I think he died", "is he dead?") | comfort | comfort | yes: urgent lines if a passage applies |
   | a vague worry ("she's acting weird")         | clarify   | clarify            | no                              |
   | a follow-up ("is it serious?")               | followUp  | —                  | yes, with the previous message; last turn's passages re-sent if the pet is the same (followUp.js) |
   | a health question                            | health    | —                  | yes                             |
   Out of scope is decided after the search: nothing found and no pet or health word in the message
   (offTopicIfNothingFound) → outOfScope line; nothing found otherwise → noAnswer line (reply rule 4).

   Which pet the answer is for (`about`; user's decision 2026-11-27): the pet the sentence that asks the question names
   ("Bantay died. Should I worry about Mochi?" → Mochi; "Mochi has fleas" in Bantay's chat → Mochi), else the selected
   pet. Its animal filter, profile line and vet list are used. A pet whose death the message states doesn't count. Two
   or more pets named → "Which pet is this about?". The search text is still the whole message.

   Urgent lines in a grief reply (user's decisions 2026-11-27):
   - dropUrgent: the death of the pet the chat is about (the selected pet; in the chat about pets in general, the
     owner's pet that died), stated without doubt or panic: urgent lines are left out, because they're written for a
     living pet (the exception to reply rule 3). If urgent lines were found and left out, and the owner has other pets
     (otherPets), the reply adds one otherPets chat line inviting questions about them (send.js urgentPart).
   - When another pet is selected ("Bantay died after eating rat poison." in Mochi's chat), urgent lines are left out
     too, and so are the selected pet's profile lines, with the same otherPets line (user's decision 2026-11-28), unless
     the message names the selected pet ("...Mochi ate some too"): then it's answered for her, urgent lines kept.
   - urgentOnly: a grief message that asks nothing more uses only the urgent lines of what's found (none when
     dropUrgent), and nothing found adds no noAnswer or outOfScope line. A death message always gets a kind reply.
   - A panic word or doubt with the death ("I think he died", "he died, he's not breathing", "Bantay is dead?") is
     panic: the comfort line, and urgent lines kept. Doubt doesn't start grief mode.

   Grief only when the owner says a pet HAS died. "Dying", "not breathing", "collapsed", "is he dead?" are panic.
   "Should I put her down?" is a question, not grief. "Lost" isn't a death phrase: it can mean missing.
   Whose death:
   - The selected pet, or another of the owner's pets by name ("Bantay passed away" while Mochi is selected): grief,
     with that pet's name in the grief line (griefFor). Grief mode belongs to the pet that died. In its own chat, for the
     rest of the conversation (messages record `petId`; no petId means the chat's own pet), `grieving` is set: no chat
     line that asks how the pet is (chatLines.js afterLoss), no profile line and no vet-list offer for it. The chat
     where it was said keeps working as usual for its own pet. In the chat about pets in general, any loss of the
     owner's own pet sets `grieving`.
   - Someone else's animal ("my neighbour's dog"), an earlier pet ("my last cat"), or "my dog" in a cat's chat: not
     grief for any of the owner's pets. If the message asks nothing more, it gets a griefOther line, which names no pet.
     If it asks something, or says something about the health of the owner's own pet, it's answered as usual ("My
     neighbour's dog died after eating chocolate. Bantay ate some too." gets the chocolate urgent lines).
   A death message is handled before "which pet?": a grieving owner isn't asked to pick a pet first. */
import { ABOUT, GREETING, SYMPTOM, THANKS, leansBack, withEnglish } from "../knowledge";
import { samePetAsLastAnswer } from "./followUp";

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Who was put down / to sleep / euthanized: a pronoun, "my dog", "our cat"..., or one of the owner's pets by name.
const PET_NOUN = "(?:my|our|the)(?:\\s+\\w+)?\\s+(?:dogs?|cats?|pupp(?:y|ies)|kittens?|pets?|boy|girl|baby|aso|pusa)";
// "Put her down on the sofa", "put Mochi down and she limped": set down, not put to sleep.
const SET_DOWN = "(?!\\s+(?:on|onto|in|into|from|off|for|gently|carefully|slowly|next|near|and\\s+(?:he|she|it|they)\\s+(?!passed|died)\\w+)\\b)";
const NIGHTLY = "(?!\\s+(?:every|each|at night|for the night|in\\s+(?:his|her|its|their|the)\\s+(?:crate|bed|room|cage))\\b)";
/* The death phrases. "Put/had <pet> down", "had <pet> put down", "<pet> was euthanized" (user's decision 2026-11-27). */
function deathWords(pets = []) {
  const who = ["him", "her", "them", "it", PET_NOUN, ...pets.filter((p) => p?.name).map((p) => escape(p.name))].join("|");
  const he = ["he", "she", "it", ...pets.filter((p) => p?.name).map((p) => escape(p.name))].join("|");
  return new RegExp(`\\b(died|has died|have died|passed away|passed on|is dead|(?:${he})['’]s dead(?! tired)|was put (?:down|to sleep)`
    + `|(?:was|got) euthani[sz]ed|euthani[sz]ed (?:${who})|namatay|patay na`
    + `|put (?:${who}) (?:down${SET_DOWN}|to sleep${NIGHTLY})|had (?:${who}) put (?:down|to sleep))\\b`, "gi");
}
// Words before "put her down" that make it a question or a plan, not something that happened.
const NOT_HAPPENED = /\b(should|shall|can|could|would|will|when|if|whether|before|how (do|does|can|could|should|would|to)|thinking (about|of)|considering|decid\w*|time to|(going|want|wants|need|needs|have|has|planning) to|afraid|scared|worried)\b[^.!?]{0,30}$/i;
// Doubt about a death: "I think he died", "Bantay might have died", "patay na yata si Bantay".
const DOUBT = /\b(i think|i guess|i believe|maybe|might|probably|possibly|not sure|unsure|seems?|looks? like|parang|baka|yata|ata)\b/i;
const PANIC = /\b(help+ ?!|please help|emergency|dying|is (he|she|it|my \w+|\w+) dead|did (he|she|it|\w+) (just )?die|not breathing|stopped breathing|can'?t breathe|collaps\w*|unconscious|not moving|won'?t wake up|hurry|asap|tulong|saklolo)\b/i;
// Where a pet died is not panic ("he died at the emergency vet").
const PLACE = /\bemergency (vet|clinic|room|hospital|center|centre)\b/gi;
const VAGUE = /\b(acting (weird|strange|odd|off|funny|different)|not (himself|herself|itself|acting right)|something('?s| is) (wrong|off)|seems? (off|weird|strange|different)|(i'?m|im) worried about (him|her|it|my \w+)|parang may mali|kakaiba)\b/i;
// Pet and health words: a message with none of them, about which nothing was found, is out of scope.
const PET_OR_HEALTH = /\b(dogs?|pupp(y|ies)|cats?|kittens?|pets?|aso|pusa|vets?|eat\w*|food|drink\w*|water|poop|pee|walk\w*|sleep\w*|play\w*|fur|skin|ears?|eyes?|paws?|teeth|nails?|weight|vaccin\w*|deworm\w*|fleas?|ticks?|worms?|spay\w*|neuter\w*|sick|ill|hurt\w*|pain|bleed\w*|injur\w*|swallow\w*|ate|poison\w*)\b/i;

// Whose death: someone else's animal, or an earlier pet, isn't one of the owner's pets.
const SOMEONE_ELSES = /\b(neighbou?r'?s?|friend'?s?|sister'?s?|brother'?s?|mom'?s|mother'?s|dad'?s|father'?s|cousin'?s?|aunt'?s?|uncle'?s?|lola'?s|someone'?s|(his|her|their) (dog|cat|pet|puppy|kitten)|a stray|another|my (last|old|previous|former|other|first|late|childhood)|our (last|old|previous|former|other|first|late)|kapitbahay|kaibigan|kapatid|pinsan|tita|tito|dati|asong gala|pusang gala|ligaw)\b/i;
const DOG_WORD = /\b(dogs?|pupp(y|ies)|aso|tuta)\b/i, CAT_WORD = /\b(cats?|kittens?|pusa|kuting)\b/i;

/* Each place the owner says an animal has died (not "is dying", not "should I put her down?"): the words before it in
   its sentence, which say whose animal it was, and whether it's said without doubt (`sure`). Tagalog says whose after
   the verb ("namatay yung aso ng kapitbahay namin", our neighbour's dog died), so there the rest of the sentence is read
   too. "Bantay is dead?" (a question right after) or "I think he died" isn't sure. */
function deaths(text, pets = []) {
  const out = [];
  for (const m of (text || "").matchAll(deathWords(pets))) {
    const before = text.slice(0, m.index), rest = text.slice(m.index + m[0].length);
    if (NOT_HAPPENED.test(before.slice(-50))) continue;
    const after = /^(namatay|patay na)/i.test(m[0]) ? rest.split(/[.!?]/)[0] : "";
    // The phrase itself is read too: in "We had to put Bantay down" the pet is inside it.
    const clause = before.slice(Math.max(before.lastIndexOf("."), before.lastIndexOf("!"), before.lastIndexOf("?")) + 1) + m[0] + after;
    out.push({ clause, sure: !DOUBT.test(clause) && !/^[^,.!?]{0,20}\?/.test(rest) });
  }
  return out;
}

/* The owner says an animal has died (any animal). With the owner's pets, "put Bantay down" counts too. */
export const saysDied = (text, pets = []) => deaths(text, pets).length > 0;

const names = (name) => new RegExp(`\\b${escape(name.toLowerCase())}\\b`);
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
const everyPet = (pet, pets) => [pet, ...pets].filter((p, i, all) => p && all.findIndex((q) => q?.id === p.id) === i);

/* The owner says THIS pet has died, without doubt: not someone else's animal, not an earlier pet, not another of the
   owner's pets, and not an animal of the other species. In a chat about pets in general (no pet), any death of their
   own pet counts. */
export function saysPetDied(text, pet = null, pets = []) {
  return deaths(text, everyPet(pet, pets)).some(({ clause, sure }) => {
    const who = whoDied(clause, pet, pets);
    return sure && (pet ? isPet(who, pet) : who === OWN);
  });
}

/* Besides saying an animal died, the message asks something, or says something about the health of the owner's own
   pets. "My neighbour's dog died." and "My neighbour's dog died. I'm so sad." don't; "...Bantay ate some too." and
   "How do I keep Mochi's kidneys healthy?" do. When one of the owner's pets died (`dead`), its own name, "my dog" and
   "he/she" are about the pet that died, so they don't count, but another pet's name or "my other dog" does. */
const QUESTION_START = /^\W*(how|what|why|when|where|which|who|can|could|should|would|will|is|are|was|does|do|did|may|might|paano|ano|bakit|kailan|saan|pwede|puwede|dapat|kailangan)\b/i;
const EXPOSED = /\b(ate|eat\w*|swallow\w*|chew\w*|lick\w*|drank|drink\w*|sniff\w*|touch\w*|play\w* with|exposed|bit|bitten|caught|sick|ill|poison\w*|kumain|nakakain)\b/i;
const MY_PET = /\b(my|our)\s+(other\s+|new\s+|younger\s+|older\s+)?(dogs?|cats?|pupp(y|ies)|kittens?|pets?|aso|pusa)\b|\b(he|she|him|her)\b/i;
const MY_OTHER_PET = /\b(my|our)\s+other\s+(dogs?|cats?|pupp(y|ies)|kittens?|pets?|aso|pusa)\b/i;
const sentencesIn = (text) => (text || "").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
export function asksMore(text = "", pets = [], dead = null) {
  const own = (s) => (dead ? MY_OTHER_PET : MY_PET).test(s)
    || pets.some((p) => p.name && p.id !== dead?.id && names(p.name).test(s.toLowerCase()));
  return text.includes("?") || sentencesIn(text)
    .some((s) => QUESTION_START.test(s) || (own(s) && (EXPOSED.test(s) || SYMPTOM.test(s) || PANIC.test(s))));
}

/* The owner's pets named in the sentence that asks the question (a "?" or a question word; with none, the whole
   message), leaving out the pets whose death the message states. */
function namedInQuestion(text, pets, except = []) {
  const all = sentencesIn(text);
  const asking = all.filter((s) => s.includes("?") || QUESTION_START.test(s));
  const lower = (asking.length ? asking : all).join(" ").toLowerCase();
  return pets.filter((p) => p.name && !except.some((d) => d.id === p.id) && names(p.name).test(lower));
}

/* Where the owner has said, without doubt or panic, that one of their pets died: the ids of those pets, and whether a loss of
   their own pet was said in the chat about pets in general. Each message is read in its own chat (`petId`; no petId
   means the chat's own pet). */
function losses(owner, pet, pets) {
  const dead = new Set();
  let general = false;
  const all = everyPet(pet, pets);
  for (const m of owner) {
    const chatPet = "petId" in m ? all.find((p) => m.petId != null && p.id === m.petId) ?? null : pet;
    const panic = PANIC.test((m.content || "").replace(PLACE, ""));   // "he died, he's not breathing!" may be wrong
    for (const { clause, sure } of deaths(m.content, all)) {
      const who = sure && !panic && whoDied(clause, chatPet, pets);
      if (who && who !== OWN) dead.add(who.id);
      if (who && !chatPet) general = true;
    }
  }
  return { dead, general };
}

export function routeMessage(messages, { pets = [], pet = null } = {}) {
  const owner = messages.filter((m) => m.role === "user" && !m.error);
  const text = (owner.at(-1)?.content || "").trim();
  const all = everyPet(pet, pets);
  const { dead, general } = losses(owner, pet, pets);
  const grieving = pet ? dead.has(pet.id) : general;
  const died = deaths(text, all).map(({ clause, sure }) => ({ who: whoDied(clause, pet, pets), sure })).filter((d) => d.who);
  const diedNow = died.filter((d) => d.sure && d.who !== OWN).map((d) => d.who);
  const named = namedInQuestion(text, all, diedNow);
  const about = named.length === 1 ? named[0] : pet;
  const aboutLost = about ? dead.has(about.id) || diedNow.some((d) => d.id === about.id) : general;
  const route = (kind, chat = [], search = false, extra = {}) => ({ kind, chat, search,
    about: about ? { id: about.id, name: about.name, species: about.species } : null,
    urgentOnly: false, dropUrgent: false, otherPets: [], carry: false, offTopicIfNothingFound: false, grieving, griefFor: null,
    show: { profile: !aboutLost, vetList: !aboutLost }, ...extra });
  if (GREETING.test(text)) return route("greeting", ["greeting"]);
  if (THANKS.test(text)) return route("thanks", ["thanks"]);
  if (ABOUT.test(text)) return route("who", ["who"]);
  // Doubt about a death of the owner's pet, or a panic word with it: panic, so the urgent lines stay.
  if (died.some((d) => !d.sure) || (died.length && PANIC.test(text.replace(PLACE, "")))) return route("comfort", ["comfort"], true);
  const sure = died.filter((d) => d.sure).map((d) => d.who);
  // The selected pet first, then another of the owner's pets by name, then their own pet in a chat with none selected.
  const lost = sure.find((who) => isPet(who, pet)) || sure.find((who) => who !== OWN) || sure.find((who) => who === OWN);
  if (lost) {
    const griefFor = lost === OWN ? null : { id: lost.id, name: lost.name };
    if (named.length > 1) return route("grief", ["grief", "whichPet"], false, { griefFor });
    // "My dog died after eating chocolate" asks nothing more: "my dog" is the pet that died (an unnamed one: {}).
    const asks = asksMore(text, pets, lost === OWN ? {} : lost);
    // Left out after the death of the pet the chat is about, when the answer is about it too (not "...Should I worry
    // about Mochi?"). Another pet's death in this chat ("Bantay died after eating rat poison." in Mochi's chat): left
    // out as well, with the selected pet's profile lines, unless the message names the selected pet ("...Mochi ate some
    // too") (user's decision 2026-11-28).
    const otherDeath = pet && !isPet(lost, pet) && lost !== OWN && named.length === 0;
    const dropUrgent = pet ? (isPet(lost, pet) && about?.id === pet.id) || otherDeath : !about || about.id === lost.id;
    const otherPets = dropUrgent ? pets.filter((p) => p.name && p.id !== lost.id && !dead.has(p.id) && !diedNow.some((d) => d.id === p.id)).map((p) => p.name) : [];
    return route("grief", ["grief"], true, { griefFor, urgentOnly: !asks, dropUrgent, otherPets,
      ...(otherDeath ? { show: { profile: false, vetList: !aboutLost } } : {}) });
  }
  if (saysDied(text, all) && !asksMore(text, pets)) return route("griefOther", ["griefOther"]);
  if (named.length > 1 || (!about && pets.length > 1)) return route("whichPet", ["whichPet"]);
  if (PANIC.test(text)) return route("comfort", ["comfort"], true);
  if (VAGUE.test(text) && !SYMPTOM.test(text)) return route("clarify", ["clarify"]);
  if (owner.length > 1 && leansBack(text)) return route("followUp", [], true, { carry: samePetAsLastAnswer(messages, about) });
  const offTopic = !PET_OR_HEALTH.test(withEnglish(text)) && !SYMPTOM.test(text);
  return route("health", [], true, { offTopicIfNothingFound: offTopic });
}
