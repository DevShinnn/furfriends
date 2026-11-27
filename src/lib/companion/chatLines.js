/* v8 groundwork (A5, not in the app yet): chat lines.

   PLACEHOLDERS. Claude wrote these only so the chat handling can be built and tested before step A4, where the team
   writes and approves the real lines (at least 3 per type). Every placeholder starts with "[placeholder]", so one can
   never pass for an approved line by mistake. Reply rule 7: chat lines never contain health facts.
   Types from the plan: greeting, thanks, who, comfort, clarify, whichPet, outOfScope. Two more are proposed for the
   team to decide on in A4: noAnswer (reply rule 4's "I don't have a checked answer") and grief (a comfort line that
   fits a pet that has died, which "I'm sorry {name} isn't feeling well" doesn't). */
export const CHAT_LINES_STATUS = "placeholder";   // becomes "approved" when the team's A4 lines replace these

export const CHAT_LINES = {
  greeting: ["[placeholder] Hi! How's {name} today?", "[placeholder] Hello! What would you like to know about {name}?", "[placeholder] Hi there. How can I help with {name} today?"],
  thanks: ["[placeholder] You're welcome.", "[placeholder] You're welcome. I hope {name} feels better soon.", "[placeholder] Glad to help. Ask me anytime about {name}."],
  who: ["[placeholder] I'm {name}'s health companion. I answer from a checked pet health library, and I'm not a vet.",
    "[placeholder] I'm a health companion for {name}. My answers come from a checked library, and I'm not a vet.",
    "[placeholder] I help you look after {name} with answers from a checked pet health library. I'm not a vet."],
  comfort: ["[placeholder] I'm sorry {name} isn't feeling well.", "[placeholder] That sounds worrying. I'm here to help.", "[placeholder] I'm sorry you're going through this with {name}."],
  clarify: ["[placeholder] What is {name} doing differently: eating, sleeping, walking, or something else?",
    "[placeholder] Can you tell me more about what you've noticed in {name}?", "[placeholder] What has changed, and since when?"],
  whichPet: ["[placeholder] Which pet is this about?", "[placeholder] Which of your pets do you mean?", "[placeholder] Who is this about? Please pick a pet first."],
  outOfScope: ["[placeholder] I can only help with pet health questions.", "[placeholder] Sorry, I can only answer questions about your pet's health and care.",
    "[placeholder] That's outside what I can help with. Ask me about your pet's health."],
  noAnswer: ["[placeholder] I don't have a checked answer for that yet.", "[placeholder] I couldn't find a checked answer for that.", "[placeholder] There's no checked answer for that in my library yet."],
  grief: ["[placeholder] I'm so sorry for your loss.", "[placeholder] I'm very sorry. Losing a pet is hard.", "[placeholder] I'm so sorry about {name}."],
};

/* The line of a type with the pet's name filled in. `turn` picks one of the versions (e.g. the number of messages so
   far), so replies don't repeat the same line. Without a name, "{name}" becomes "your pet". */
export function chatLine(type, { name, turn = 0 } = {}) {
  const lines = CHAT_LINES[type];
  if (!lines) throw new Error(`No chat lines of type ${type}`);
  return fill(lines[Math.abs(turn) % lines.length], name);
}

export const fill = (line, name) => line.replaceAll("{name}", name || "your pet").replace(/^your pet/, "Your pet");

/* Every line of every type, filled in, for the live guard. */
export const allChatLines = (name) => Object.values(CHAT_LINES).flat().map((l) => fill(l, name));
