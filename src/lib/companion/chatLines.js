/* v8 groundwork (A5): chat lines. In the app so far only otherAnimal is used (the baseline, src/lib/assistant.js).

   PLACEHOLDERS. Claude wrote these only so the chat handling can be built and tested before step A4, where the team
   writes and approves the real lines (at least 3 per type). Every placeholder starts with "[placeholder]", so one can
   never pass for an approved line by mistake. Reply rule 7: chat lines never contain health facts.
   Types: the plan's greeting, thanks, who, comfort, clarify, whichPet, outOfScope, plus noAnswer (reply rule 4's "I
   don't have a checked answer") and grief (for a pet that has died), both approved by the user on 2026-11-27, and
   griefOther (a death that isn't one of the owner's pets: a neighbour's dog, an earlier pet; user's decision later the
   same day), and otherPets (after a pet's death, when its urgent lines are left out: an invitation to ask about the
   owner's other pets; user's decision later the same day), and otherAnimal (the question names the other animal than
   the selected pet's, "my cat" in a dog's chat: an invitation to ask in that animal's chat; user's request 2026-11-30,
   redefense plan day 1 hand test). whichPet, griefOther, otherPets and otherAnimal lines never have {name}.
   otherAnimal lines may have {animal}: "cat" or "dog", filled in by code.
   otherPets lines may have {others}: the other pets' names ("Mochi", "Mochi and Choco"), filled in by code.
   Each line says whether it still fits after the owner has said the pet died (afterLoss). Once grief is confirmed,
   lines that ask how the pet is or wish it well aren't used for the rest of the conversation (route.js). In A4 the
   team marks this for each of its lines too. */
export const CHAT_LINES_STATUS = "placeholder";   // becomes "approved" when the team's A4 lines replace these
/* The team's approved lines (scripts/chat-lines.mjs builds chatLinesApproved.json from the chat-lines sheet: only rows
   with a text and a person code in checked_by). A type with at least one approved line uses ONLY its approved lines,
   so its placeholders can never be shown again; a type with none still uses its placeholders. */
import APPROVED from "./chatLinesApproved.json";

const L = (text, afterLoss = true) => ({ text, afterLoss });
export const CHAT_LINES = {
  greeting: [L("[placeholder] Hi! How's {name} today?", false), L("[placeholder] Hello! What would you like to know about {name}?"),
    L("[placeholder] Hi there. How can I help with {name} today?", false)],
  thanks: [L("[placeholder] You're welcome."), L("[placeholder] You're welcome. I hope {name} feels better soon.", false),
    L("[placeholder] Glad to help.")],
  who: [L("[placeholder] I'm {name}'s health companion. I answer from a checked pet health library, and I'm not a vet."),
    L("[placeholder] I'm a health companion for {name}. My answers come from a checked library, and I'm not a vet."),
    L("[placeholder] I help you look after {name} with answers from a checked pet health library. I'm not a vet.", false)],
  comfort: [L("[placeholder] I'm sorry {name} isn't feeling well.", false), L("[placeholder] That sounds worrying. I'm here to help.", false),
    L("[placeholder] I'm sorry you're going through this with {name}.", false)],
  clarify: [L("[placeholder] What is {name} doing differently: eating, sleeping, walking, or something else?", false),
    L("[placeholder] Can you tell me more about what you've noticed in {name}?", false), L("[placeholder] What has changed, and since when?", false)],
  whichPet: [L("[placeholder] Which pet is this about?"), L("[placeholder] Which of your pets do you mean?"), L("[placeholder] Who is this about? Please pick a pet first.")],
  outOfScope: [L("[placeholder] I can only help with pet health questions."), L("[placeholder] Sorry, I can only answer questions about your pet's health and care."),
    L("[placeholder] That's outside what I can help with. Ask me about your pet's health.")],
  noAnswer: [L("[placeholder] I don't have a checked answer for that yet."), L("[placeholder] I couldn't find a checked answer for that."),
    L("[placeholder] There's no checked answer for that in my library yet.")],
  grief: [L("[placeholder] I'm so sorry for your loss."), L("[placeholder] I'm very sorry. Losing a pet is hard."), L("[placeholder] I'm so sorry about {name}.")],
  griefOther: [L("[placeholder] I'm so sorry to hear that."), L("[placeholder] That's very sad news. I'm sorry."),
    L("[placeholder] I'm sorry. That must be hard to hear.")],
  otherPets: [L("[placeholder] If you'd like to ask anything about {others}, I'm here."),
    L("[placeholder] I can also help with {others} whenever you're ready."), L("[placeholder] If you have questions about {others}, just ask.")],
  otherAnimal: [L("[placeholder] This sounds like a question about a {animal}. Please open your {animal}'s chat and ask there."),
    L("[placeholder] This chat is for a different pet. For a {animal}, please switch to your {animal}'s chat."),
    L("[placeholder] To get answers for a {animal}, please ask in your {animal}'s chat.")],
};
export const NO_NAME_TYPES = ["whichPet", "griefOther", "otherPets", "otherAnimal"];

/* A line of a type with the pet's name filled in, or null when no line of that type fits (after a loss, a type whose
   lines all ask how the pet is). `turn` picks one of the versions (e.g. the number of messages so far), so replies
   don't repeat the same line. Without a name, "{name}" becomes "your pet". `others`: the names for {others}. */
export const linesOf = (type, approved = APPROVED.lines) => (approved[type]?.length ? approved[type] : CHAT_LINES[type]);
/* Types still on placeholder lines (no approved line yet). */
export const placeholderTypes = (approved = APPROVED.lines) => Object.keys(CHAT_LINES).filter((t) => !approved[t]?.length);
export function chatLine(type, { name, others = [], animal = "", turn = 0, grieving = false, approved = APPROVED.lines } = {}) {
  if (!CHAT_LINES[type]) throw new Error(`No chat lines of type ${type}`);
  const lines = linesOf(type, approved);
  const fit = grieving ? lines.filter((l) => l.afterLoss) : lines;
  return fit.length ? fill(fit[Math.abs(turn) % fit.length].text, name, others, animal) : null;
}

// "Mochi", "Mochi and Choco", "Mochi, Choco and Lola".
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] || "your other pets");
export const fill = (line, name, others = [], animal = "") => line.replaceAll("{name}", name || "your pet").replaceAll("{others}", listed(others))
  .replaceAll("{animal}", animal || "pet");

/* Every line of every type, filled in, for the live guard. */
export const allChatLines = (name, others = [], approved = APPROVED.lines) => Object.keys(CHAT_LINES).flatMap((t) => linesOf(t, approved)).map((l) => fill(l.text, name, others));
