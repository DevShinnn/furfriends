import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guardReply } from "../src/lib/companion/guard";
import { profileLines } from "../src/lib/companion/profile";
import { CHAT_LINES, CHAT_LINES_STATUS, NO_NAME_TYPES, allChatLines, chatLine } from "../src/lib/companion/chatLines";
import { asksMore, routeMessage, saysDied, saysPetDied } from "../src/lib/companion/route";
import { followUpPlan, lastSentIds, passagesToSend } from "../src/lib/companion/followUp";
import { isCutOff, passageBody, passageUnits, sentencesOf } from "../src/lib/companion/sentences";
import { buildReply, passageLines, withContext } from "../src/lib/companion/reply";
import { URGENT, fullSource, isUrgent, modelSource, urgentPart } from "../src/lib/companion/send";
import URGENT_MARKS from "../src/lib/companion/urgentMarks.json";
import { readCsv } from "../scripts/csv.mjs";
import { SYMPTOM } from "../src/lib/knowledge";
import { sourcesFor } from "../src/lib/prompt";
import { urgentGuides } from "../src/lib/emergency";
import { BANTAY, CHOCO, LOLA, MOCHI, OSCAR, TODAY, TWO_PETS } from "./fixtures/companion-profiles";

/* v8 groundwork for step A5 (docs/ai-v8-plan.md): built and tested on its own, NOT used by the app yet. The pets are
   simulated (tests/fixtures/companion-profiles.js) and the chat lines are placeholders until the team's A4 lines. */
const library = JSON.parse(readFileSync("public/knowledge/index.json", "utf8")).entries;
const splits = JSON.parse(readFileSync("ai-server/data/passages/mixed_splits.json", "utf8")).splits;
const passages = [...library.filter((e) => !e.of), ...splits];   // 397 + 10 splits
const passage = (id) => library.find((e) => e.id === id);
const user = (content, pet) => (pet === undefined ? { role: "user", content } : { role: "user", content, petId: pet ? pet.id : null });
const answer = (id, pet) => ({ role: "assistant", content: "…", match: { id }, petId: pet ? pet.id : null });

describe("v8 groundwork, not in the app yet: the profile template", () => {
  it("[FR10.6] v8 groundwork, not in the app yet: the profile line uses only what the record has, and a weight comes with the day it was logged", () => {
    expect(profileLines(MOCHI, { today: TODAY })).toEqual(["Mochi is a 4-month-old female Puspin cat.", "She weighed 1.8 kg on 12 November."]);
    expect(profileLines(LOLA, { today: TODAY })).toEqual(["Lola is a 13-year-old female Persian cat.", "She weighed 4.1 kg on 3 March 2025."]);
    // A profile weight with no logged day isn't said; neutered comes from the surgery in the health log.
    expect(profileLines(BANTAY, { today: TODAY })).toEqual(["Bantay is a 3-year-old male Aspin dog, neutered."]);
    // "Mixed" isn't a breed to name, and "an" before "8".
    expect(profileLines(OSCAR, { today: TODAY })).toEqual(["Oscar is an 8-year-old male dog."]);
    // Nothing known but the name and species: no age, sex, breed, weight, and never "not spayed".
    expect(profileLines(CHOCO, { today: TODAY })).toEqual(["Choco is a dog."]);
    expect(profileLines(null)).toEqual([]);
  });
});

describe("v8 groundwork, not in the app yet: chat lines", () => {
  it("[FR10.2] v8 groundwork, not in the app yet: every chat line type has at least 3 versions, all marked as placeholders and free of health facts", () => {
    expect(CHAT_LINES_STATUS).toBe("placeholder");
    for (const type of ["greeting", "thanks", "who", "comfort", "clarify", "whichPet", "outOfScope", "noAnswer", "grief", "griefOther", "otherPets"]) {
      expect(CHAT_LINES[type]?.length, type).toBeGreaterThanOrEqual(3);
    }
    // Which pet?, another animal's death and the invitation to ask about the other pets have no pet to name.
    for (const type of NO_NAME_TYPES) for (const { text } of CHAT_LINES[type]) expect(text, type).not.toContain("{name}");
    for (const [type, lines] of Object.entries(CHAT_LINES)) for (const { text } of lines) if (type !== "otherPets") expect(text, type).not.toContain("{others}");
    expect(chatLine("otherPets", { others: ["Mochi"] })).toBe("[placeholder] If you'd like to ask anything about Mochi, I'm here.");
    expect(chatLine("otherPets", { others: ["Mochi", "Choco", "Lola"], turn: 1 })).toBe("[placeholder] I can also help with Mochi, Choco and Lola whenever you're ready.");
    for (const { text } of Object.values(CHAT_LINES).flat()) {
      expect(text.startsWith("[placeholder] "), text).toBe(true);
      expect(SYMPTOM.test(text), `health word in ${text}`).toBe(false);   // reply rule 7
    }
    expect(chatLine("greeting", { name: "Mochi", turn: 0 })).toBe("[placeholder] Hi! How's Mochi today?");
    expect(chatLine("greeting", { name: "Mochi", turn: 1 })).not.toBe(chatLine("greeting", { name: "Mochi", turn: 0 }));
    expect(chatLine("whichPet", {})).toBe("[placeholder] Which pet is this about?");
  });

  it("[FR10.2] v8 groundwork, not in the app yet: after a loss, no line asks how the pet is or wishes it well", () => {
    for (let turn = 0; turn < 3; turn++) {
      expect(chatLine("greeting", { name: "Mochi", turn, grieving: true })).toBe("[placeholder] Hello! What would you like to know about Mochi?");
      expect(chatLine("thanks", { name: "Mochi", turn, grieving: true })).not.toMatch(/feels better/);
    }
    expect(chatLine("comfort", { name: "Mochi", grieving: true })).toBeNull();   // "isn't feeling well" doesn't fit: the grief lines do
    expect(chatLine("grief", { name: "Mochi", turn: 2, grieving: true })).toBe("[placeholder] I'm so sorry about Mochi.");
  });
});

describe("v8 groundwork, not in the app yet: chat handling", () => {
  const route = (text, opts = { pet: MOCHI, pets: [MOCHI] }, before = []) => routeMessage([...before, user(text)], opts);
  const asBantay = { pet: BANTAY, pets: [BANTAY] };

  it("[FR10.2] v8 groundwork, not in the app yet: greetings, thanks and 'who are you?' get a chat line and no search", () => {
    expect(route("hi")).toMatchObject({ kind: "greeting", chat: ["greeting"], search: false });
    expect(route("salamat po")).toMatchObject({ kind: "thanks", search: false });
    expect(route("who are you?")).toMatchObject({ kind: "who", search: false });
  });

  it("[FR10.7] v8 groundwork, not in the app yet: an owner with several pets and none selected is asked which pet first", () => {
    expect(route("can she eat grapes?", { pet: null, pets: TWO_PETS })).toMatchObject({ kind: "whichPet", search: false });
    expect(route("hi", { pet: null, pets: TWO_PETS }).kind).toBe("greeting");          // a greeting needs no pet
    expect(route("can she eat grapes?", { pet: null, pets: [MOCHI] }).kind).toBe("health");   // one pet: no need to ask
  });

  it("[FR10.4] v8 groundwork, not in the app yet: a vague worry gets a clarifying question; a symptom is searched", () => {
    expect(route("she's acting weird")).toMatchObject({ kind: "clarify", chat: ["clarify"], search: false });
    expect(route("she's acting weird and vomiting")).toMatchObject({ kind: "health", search: true });
  });

  it("[FR10.4] v8 groundwork, not in the app yet: grief only when the pet has died; dying, not breathing or collapsed is panic and still searched for urgent lines", () => {
    for (const [died, opts] of [["my dog died this morning", asBantay], ["My cat passed away last night, could it have been the lilies?", undefined],
      ["We put her to sleep yesterday", undefined], ["We had to put him down last week", asBantay], ["the vet euthanized him", asBantay],
      ["namatay na yung aso ko", asBantay], ["Mochi died last night. Could it have been the lilies?", undefined]]) {
      expect(saysDied(died), died).toBe(true);
      // A question in it is still answered; without one, found passages give only their urgent lines.
      expect(route(died, opts), died).toMatchObject({ kind: "grief", chat: ["grief"], search: true, grieving: true, urgentOnly: !died.includes("?") });
    }
    expect(route("My dog died after eating chocolate", asBantay).urgentOnly).toBe(true);   // the cause of its death isn't a question
    for (const alive of ["my dog is dying", "help! my cat is not breathing", "She collapsed in the yard", "Is my dog dead?", "he's unconscious and won't wake up"]) {
      expect(saysDied(alive), alive).toBe(false);
      expect(route(alive), alive).toMatchObject({ kind: "comfort", chat: ["comfort"], search: true, grieving: false });
    }
    for (const question of ["Should I put her down?", "When is it time to put him to sleep?", "Do I have to have her euthanized?"]) {
      expect(saysDied(question), question).toBe(false);
      expect(route(question).kind, question).toBe("health");
    }
  });

  it("[FR10.4] v8 groundwork, not in the app yet: someone else's animal or an earlier pet dying isn't grief: the question or emergency in it is answered as usual", () => {
    const chocolate = "My neighbour's dog died after eating chocolate. Bantay ate some too.";
    expect(saysDied(chocolate)).toBe(true);
    expect(saysPetDied(chocolate, BANTAY, [BANTAY])).toBe(false);
    expect(route(chocolate, asBantay)).toMatchObject({ kind: "health", search: true, grieving: false, show: { profile: true, vetList: true } });
    expect(urgentGuides(chocolate).map((g) => g.slug)).toContain("poisoning");   // the chocolate urgent lines (first-aid guide)
    const kidneys = "My last cat died of kidney disease. How do I keep Mochi's kidneys healthy?";
    expect(saysPetDied(kidneys, MOCHI, [MOCHI])).toBe(false);
    expect(route(kidneys)).toMatchObject({ kind: "health", search: true, grieving: false });
    // Another of the owner's pets by name, or "my dog" in a cat's chat, isn't this pet.
    expect(saysPetDied("Bantay died yesterday", MOCHI, TWO_PETS)).toBe(false);
    expect(saysPetDied("my dog died yesterday", MOCHI, TWO_PETS)).toBe(false);
    expect(saysPetDied("my dog died yesterday", BANTAY, TWO_PETS)).toBe(true);
    // Said in one sentence, the owner's own pet's exposure still makes it a health question.
    expect(route("My neighbour's dog died after eating chocolate and my dog ate some too.", asBantay)).toMatchObject({ kind: "health", search: true });
    // Panic about the owner's own pet is panic: the comfort line and the urgent lines.
    expect(route("My neighbour's dog died and now my dog is not breathing!", asBantay)).toMatchObject({ kind: "comfort", search: true });
  });

  it("[FR10.4] v8 groundwork, not in the app yet: another animal's death with nothing asked gets a kind line that names no pet, never 'out of scope' or 'no checked answer'", () => {
    const asMochi = { pet: MOCHI, pets: TWO_PETS };
    for (const [text, opts] of [["My neighbour's dog died.", asMochi], ["My neighbour's dog died.", asBantay], ["My neighbour's dog died.", { pet: null, pets: TWO_PETS }],
      ["My neighbour's dog died after eating chocolate.", asBantay], ["My friend's cat passed away last week.", asMochi],
      ["My last cat died of kidney disease.", asMochi], ["my dog died yesterday", asMochi], ["My neighbour's dog died. I'm so sad.", asMochi],
      ["Namatay yung aso ng kapitbahay namin.", asMochi], ["Namatay yung aso ng kapitbahay namin.", asBantay]]) {
      expect(asksMore(text, opts.pets), text).toBe(false);
      expect(route(text, opts), text).toMatchObject({ kind: "griefOther", chat: ["griefOther"], search: false, grieving: false, griefFor: null,
        show: { profile: true, vetList: true } });
    }
    const line = chatLine("griefOther", { name: "Mochi" });
    expect(line).not.toMatch(/Mochi|your pet|\{name\}/);
    // Nothing is said about the owner's own pets afterwards: Mochi's chat goes on as usual.
    const before = [user("My neighbour's dog died.", MOCHI), { role: "assistant", content: line, petId: MOCHI.id }];
    expect(routeMessage([...before, user("hi", MOCHI)], asMochi)).toMatchObject({ kind: "greeting", grieving: false });
  });

  it("[FR10.4] v8 groundwork, not in the app yet: another of the owner's pets by name gets grief mode for that pet, with its name in the grief line", () => {
    const said = user("Bantay passed away.", MOCHI);   // in Mochi's chat
    const now = routeMessage([said], { pet: MOCHI, pets: TWO_PETS });
    expect(now).toMatchObject({ kind: "grief", chat: ["grief"], griefFor: { id: BANTAY.id, name: "Bantay" }, urgentOnly: true,
      grieving: false, dropUrgent: true, otherPets: ["Mochi"], show: { profile: false, vetList: true } });   // no Mochi profile line under it (2026-11-28)
    expect(chatLine("grief", { name: now.griefFor.name, turn: 2, grieving: true })).toBe("[placeholder] I'm so sorry about Bantay.");
    // Grief mode belongs to Bantay: his chat drops the lines that ask how he is, the profile line and vet-list offers.
    const before = [said, { role: "assistant", content: "…", petId: MOCHI.id }];
    expect(routeMessage([...before, user("hi", BANTAY)], { pet: BANTAY, pets: TWO_PETS })).toMatchObject({ kind: "greeting", grieving: true, show: { profile: false, vetList: false } });
    expect(routeMessage([...before, user("hi", MOCHI)], { pet: MOCHI, pets: TWO_PETS })).toMatchObject({ kind: "greeting", grieving: false });
    // With no pet selected, the owner isn't asked "which pet?" first.
    expect(routeMessage([user("Bantay passed away.", null)], { pet: null, pets: TWO_PETS })).toMatchObject({ kind: "grief", griefFor: { name: "Bantay" } });
    // A question about the other pet is still answered.
    expect(route("Bantay died after eating chocolate. Mochi ate some too.", { pet: MOCHI, pets: TWO_PETS })).toMatchObject({ kind: "grief", griefFor: { name: "Bantay" }, urgentOnly: false });
  });

  it("[FR10.4] v8 groundwork, not in the app yet: 'put Bantay down', 'had him put to sleep', 'was euthanized' are deaths; 'lost' and setting a pet down are not", () => {
    const asBantay2 = { pet: BANTAY, pets: TWO_PETS }, asMochi = { pet: MOCHI, pets: TWO_PETS };
    for (const [text, opts] of [["We had to put Bantay down today.", asBantay2], ["We had Bantay put down this morning.", asBantay2],
      ["We had him put to sleep yesterday.", asBantay2], ["The vet put Mochi to sleep yesterday.", asMochi], ["We put our cat to sleep last week.", asMochi],
      ["Bantay was euthanized this morning.", asBantay2], ["We euthanized Bantay on Monday.", asBantay2], ["He's dead.", asBantay2]]) {
      expect(saysDied(text, TWO_PETS), text).toBe(true);
      expect(routeMessage([user(text, opts.pet)], opts), text).toMatchObject({ kind: "grief", griefFor: { name: opts.pet.name }, grieving: true });
    }
    // In Mochi's chat, "put Bantay down" is Bantay's death, not Mochi's.
    expect(routeMessage([user("We had to put Bantay down today.", MOCHI)], asMochi)).toMatchObject({ kind: "grief", griefFor: { name: "Bantay" }, grieving: false });
    for (const text of ["I lost Bantay at the park.", "I lost Mochi yesterday, she ran out the door.", "I put Mochi down on the sofa and she limped.",
      "I put Mochi down and she limped.", "How do I put my puppy to sleep?", "I put Bantay to sleep in his crate every night."]) {
      expect(saysDied(text, TWO_PETS), text).toBe(false);
    }
    expect(route("I lost Mochi yesterday, she ran out the door.", asMochi).kind).toBe("health");
  });

  it("[FR10.4] v8 groundwork, not in the app yet: after the selected pet's death, urgent lines are left out and the other pets are offered; doubt or panic keeps them", () => {
    const poison = "Bantay died after eating rat poison.";
    const r = routeMessage([user(poison, BANTAY)], { pet: BANTAY, pets: TWO_PETS });
    expect(r).toMatchObject({ kind: "grief", griefFor: { name: "Bantay" }, dropUrgent: true, otherPets: ["Mochi"], urgentOnly: true });
    // The passages the search sends for it (guide-poisoning, q2028dc) have 4 urgent lines, written for a living pet.
    const texts = ["guide-poisoning", "q2028dc"].map((id) => passageBody(fullSource(passage(id)).text));
    expect(urgentPart(texts).passages.reduce((n, p) => n + p.picks.length, 0)).toBe(4);
    expect(urgentPart(texts, r)).toEqual({ passages: [], dropped: 4, chat: ["otherPets"] });
    // An only pet: nobody to offer. Nothing urgent found: nothing was left out, so no offer either.
    const only = routeMessage([user(poison, BANTAY)], { pet: BANTAY, pets: [BANTAY] });
    expect(only).toMatchObject({ dropUrgent: true, otherPets: [] });
    expect(urgentPart(texts, only)).toEqual({ passages: [], dropped: 4, chat: [] });
    expect(urgentPart([], r).chat).toEqual([]);
    // Doubt or panic with the death: panic, urgent lines kept, no grief mode.
    for (const text of ["I think Bantay died.", "Bantay might have died, he's not moving.", "Bantay died, he's not breathing!", "Bantay is dead?",
      "Is Bantay dead?", "Did Bantay just die?", "Patay na yata si Bantay."]) {
      expect(routeMessage([user(text, BANTAY)], { pet: BANTAY, pets: TWO_PETS }), text).toMatchObject({ kind: "comfort", search: true, dropUrgent: false, grieving: false });
    }
    // Where it happened isn't panic.
    expect(routeMessage([user("Bantay died at the emergency vet last night.", BANTAY)], { pet: BANTAY, pets: TWO_PETS })).toMatchObject({ kind: "grief", dropUrgent: true });
    // Another pet selected: left out too, with Mochi's profile lines, and the same invitation (user's decision 2026-11-28).
    expect(routeMessage([user(poison, MOCHI)], { pet: MOCHI, pets: TWO_PETS })).toMatchObject({ kind: "grief", griefFor: { name: "Bantay" }, dropUrgent: true,
      otherPets: ["Mochi"], show: { profile: false } });
    // Unless the message names Mochi: then it's answered for her, urgent lines kept.
    expect(routeMessage([user("Bantay died after eating rat poison. Mochi ate some too.", MOCHI)], { pet: MOCHI, pets: TWO_PETS })).toMatchObject({ dropUrgent: false, about: { name: "Mochi" } });
  });

  it("[FR10.7] v8 groundwork, not in the app yet: a question naming another of the owner's pets is answered for that pet; naming two asks which pet", () => {
    const asBantay2 = { pet: BANTAY, pets: TWO_PETS };
    const mochi = { id: MOCHI.id, name: "Mochi", species: "Cat" };
    expect(routeMessage([user("Bantay died. Should I worry about Mochi?", BANTAY)], asBantay2)).toMatchObject({ kind: "grief", griefFor: { name: "Bantay" },
      about: mochi, dropUrgent: false, urgentOnly: false, show: { profile: true, vetList: true } });   // cat filter, Mochi's profile line and vet list
    expect(routeMessage([user("Mochi has fleas", BANTAY)], asBantay2)).toMatchObject({ kind: "health", about: mochi, show: { profile: true, vetList: true } });
    expect(routeMessage([user("Bantay and Mochi both have fleas", BANTAY)], asBantay2)).toMatchObject({ kind: "whichPet", chat: ["whichPet"], search: false });
    // No pet selected: a message naming one pet needs no "which pet?".
    expect(routeMessage([user("Mochi has fleas", null)], { pet: null, pets: TWO_PETS })).toMatchObject({ kind: "health", about: mochi });
    // Naming only the selected pet changes nothing.
    expect(routeMessage([user("Does Bantay need a rabies shot?", BANTAY)], asBantay2).about).toMatchObject({ name: "Bantay" });
  });

  it("[FR10.4] v8 groundwork, not in the app yet: grief is about one pet: its chat drops the profile line and vet-list offers; another pet's chat works as usual", () => {
    const before = [user("my dog died this morning", BANTAY), answer(null, BANTAY)];
    expect(routeMessage([...before, user("hi", BANTAY)], { pet: BANTAY, pets: TWO_PETS })).toMatchObject({ kind: "greeting", grieving: true, show: { profile: false, vetList: false } });
    expect(routeMessage([...before, user("could it have been something he ate?", BANTAY)], { pet: BANTAY, pets: TWO_PETS })).toMatchObject({ grieving: true, show: { profile: false, vetList: false } });
    // The owner switches to Mochi: everything works normally.
    expect(routeMessage([...before, user("hi", MOCHI)], { pet: MOCHI, pets: TWO_PETS })).toMatchObject({ kind: "greeting", grieving: false, show: { profile: true, vetList: true } });
  });

  it("[FR10.5] v8 groundwork, not in the app yet: a follow-up is searched with the question before it and carries last turn's passages", () => {
    const before = [user("When should I spay my cat?"), answer("qca693b", MOCHI)];
    expect(route("is it painful?", undefined, before)).toMatchObject({ kind: "followUp", search: true, carry: true });
    expect(route("is it painful?")).toMatchObject({ kind: "health", carry: false });   // nothing before it
  });

  it("[FR10.3] v8 groundwork, not in the app yet: a message with no pet or health word is out of scope only if nothing is found", () => {
    expect(route("what's the capital of France?")).toMatchObject({ kind: "health", search: true, offTopicIfNothingFound: true });
    expect(route("can my cat eat tuna?")).toMatchObject({ offTopicIfNothingFound: false });
  });
});

describe("v8 groundwork, not in the app yet: follow-up search", () => {
  it("[FR10.5] v8 groundwork, not in the app yet: last turn's passages are sent again first, then the search results, without repeats", () => {
    const messages = [user("When should I spay my cat?"), answer("qca693b", MOCHI), user("is it painful?")];
    const plan = followUpPlan(messages, { pet: MOCHI });
    expect(plan.follows).toBe(true);
    expect(plan.carryIds).toEqual(["qca693b"]);
    expect(plan.query).toMatch(/spay/i);   // the app's queryText joins the follow-up to the question before it
    const found = [passage("qca693b"), passage("q93dbf2")];
    expect(passagesToSend({ entries: library }, plan.carryIds, found, 3).map((e) => e.id)).toEqual(["qca693b", "q93dbf2"]);
    expect(lastSentIds([{ role: "assistant", content: "…", sources: [{ id: "a" }, { id: "b" }, { id: "a" }] }])).toEqual(["a", "b"]);
    expect(followUpPlan([...messages.slice(0, 2), user("How often should I deworm my puppy?")], { pet: MOCHI }).carryIds).toEqual([]);
  });

  it("[FR10.7] v8 groundwork, not in the app yet: an owner who switches from the dog to the cat doesn't get the dog's passages re-sent", () => {
    // Bantay's answer used q93dbf2 (deworming a puppy, a dogs' passage); the owner then picks Mochi and asks a follow-up.
    const messages = [user("How often should I deworm him?"), answer("q93dbf2", BANTAY), user("is it the same?")];
    expect(passage("q93dbf2").sp).toBe("dog");
    expect(routeMessage(messages, { pets: TWO_PETS, pet: MOCHI })).toMatchObject({ kind: "followUp", carry: false });
    expect(followUpPlan(messages, { pet: MOCHI }).carryIds).toEqual([]);
    expect(followUpPlan(messages, { pet: BANTAY }).carryIds).toEqual(["q93dbf2"]);   // same pet: carried
    expect(followUpPlan([user("How often should I deworm him?"), { role: "assistant", content: "…", match: { id: "q93dbf2" } }, user("is it the same?")], { pet: BANTAY }).carryIds).toEqual([]);
    const catsOnly = (e) => e.sp !== "dog";   // once passages are tagged: the animal filter applies to carried passages too
    expect(passagesToSend({ entries: library }, ["q93dbf2"], [passage("qca693b")], 3, { allow: catsOnly }).map((e) => e.id)).toEqual(["qca693b"]);
  });
});

describe("v8 groundwork, not in the app yet: list items and sentences that need context", () => {
  const spay = passage("qca693b");
  const units = passageUnits(spay.a);

  it("[FR10.3] v8 groundwork, not in the app yet: a list item comes with its header and a 'This ...' sentence with the one before it, in passage order", () => {
    const litters = units.find((u) => u.text === "No heat cycles and no unplanned litters");
    expect(units[litters.header].text).toBe("Benefits include:");
    expect(passageLines(units, [litters.i])).toEqual(["Benefits include:", "- No heat cycles and no unplanned litters"]);
    // A header that sits above a blank line still counts (qcdb506: "To move your pet safely:", a blank line, then the list).
    const potty = passageUnits(passage("qcdb506").a);
    const protect = potty.find((u) => u.text === "Protect yourself.");
    expect(potty[protect.header].text).toBe("To move your pet safely:");
    // "This ..." needs the sentence before it.
    const t = passageUnits("Grapes are toxic to dogs. This can cause kidney failure.");
    expect(withContext(t, [1])).toEqual([0, 1]);
    expect(passageUnits("This is an emergency.")[0].needs).toEqual([]);   // opening a passage: it refers to the question
  });

  it("[FR10.3] v8 groundwork, not in the app yet: the reply builder adds what picked sentences need, and the guard fails a list item without its header", () => {
    const sources = [fullSource(spay)];
    const litters = units.findIndex((u) => u.text === "No heat cycles and no unplanned litters");
    const reply = buildReply({ chat: [chatLine("greeting", { name: "Mochi" })], profile: profileLines(MOCHI, { today: TODAY }), passages: [{ text: spay.a, picks: [litters] }] });
    expect(reply.split("\n")).toEqual(["[placeholder] Hi! How's Mochi today?", "Mochi is a 4-month-old female Puspin cat.", "She weighed 1.8 kg on 12 November.",
      "Benefits include:", "- No heat cycles and no unplanned litters"]);
    expect(guardReply(reply, { sources, chatLines: allChatLines("Mochi"), profileLines: profileLines(MOCHI, { today: TODAY }) }).ok).toBe(true);
    const alone = guardReply("- No heat cycles and no unplanned litters", { sources });
    expect(alone).toMatchObject({ ok: false, unknown: [] });
    expect(alone.missingContext[0].needs).toEqual(["benefits include"]);
  });

  it("[FR10.4] v8 groundwork, not in the app yet: an urgent list header never shows without its items: the builder brings them, and the guard fails a header alone", () => {
    // The A5 bug (Decisions 19, row bd80159c-a1): "Go to the vet now if he:" was shown with nothing under it.
    const limp = passage("q0e1e08");
    const sources = [fullSource(limp)];
    const lu = passageUnits(limp.a);
    const header = lu.find((u) => u.text === "Go to the vet now if he:");
    expect(isUrgent(header.text)).toBe(true);
    expect(header.items.map((i) => lu[i].text)).toEqual(["Won't put any weight on the leg, or the leg looks bent or swollen", "Can't stand or walk without help",
      "Was hit by a vehicle or attacked by another animal", "Is in severe pain, or the limp came on suddenly and badly"]);
    // Picked alone (as code adds an urgent header): all of its items come with it.
    const lines = passageLines(lu, [header.i]);
    expect(lines).toEqual(["Go to the vet now if he:", "- Won't put any weight on the leg, or the leg looks bent or swollen", "- Can't stand or walk without help",
      "- Was hit by a vehicle or attacked by another animal", "- Is in severe pain, or the limp came on suddenly and badly"]);
    expect(guardReply(lines.join("\n"), { sources }).ok).toBe(true);
    // With one of its items picked, only that item is shown (the header comes with it, as before).
    expect(passageLines(lu, [header.items[1]])).toEqual(["Go to the vet now if he:", "- Can't stand or walk without help"]);
    expect(passageLines(lu, [header.i, header.items[1]])).toEqual(["Go to the vet now if he:", "- Can't stand or walk without help"]);
    // A header that isn't a list header (no ":") brings nothing: "Limping usually means pain..." stays one line.
    expect(lu[0].items).toEqual([]);
    // The guard: the header with nothing under it fails, even with other sentences of the passage around it.
    const bad = guardReply(["Go to the vet now if he:", "See your vet within 24 hours if the limp lasts more than a day or is getting worse."].join("\n"), { sources });
    expect(bad).toMatchObject({ ok: false, unknown: [], missingContext: [], danglingHeaders: ["Go to the vet now if he:"] });
    // An item placed before its header doesn't count as under it (and fails on its own context too).
    expect(guardReply(["- Can't stand or walk without help", "Go to the vet now if he:"].join("\n"), { sources }).danglingHeaders).toEqual(["Go to the vet now if he:"]);
    expect(guardReply(["First aid at home:", "- Keep him calm and limit his activity."].join("\n"), { sources }).ok).toBe(true);
    // A ":" line that ends its passage has no items (gov-52): the builder leaves it out and the guard fails it alone.
    const plane = passage("gov-52");
    const pu = passageUnits(plane.a);
    const last = pu.at(-1);
    expect(last.text).toBe("If you must bring your pet on a flight, here are suggestions to keep your pet safe:");
    expect(passageLines(pu, [last.i])).toEqual([]);
    expect(passageLines(pu, pu.map((u) => u.i))).toEqual(["Traveling with pets by plane takes careful preparation and planning and could also be costly."]);
    expect(guardReply(last.text, { sources: [fullSource(plane)] }).danglingHeaders).toEqual([last.text]);
  });
});

describe("v8 groundwork, not in the app yet: what is sent", () => {
  it("[FR10.4] v8 groundwork, not in the app yet: the model's passages are cut at a whole sentence, and urgent sentences are always sent", () => {
    let cut = 0;
    for (const e of passages) {
      const sent = modelSource(e);
      expect(sent.text, e.id).not.toMatch(/ …$/);
      if (sent.cut) cut++;
      const full = passageUnits(passageBody(fullSource(e).text));
      const kept = new Set(sentencesOf(passageBody(sent.text)));
      for (const u of full.filter((x) => isUrgent(x.text))) expect(kept.has(u.text), `${e.id}: ${u.text}`).toBe(true);
    }
    expect(cut).toBe(18);   // 21 are cut by the live app's word cut; 3 fit once list markers aren't counted
    // q4e6b63's urgent line comes after the live app's cut (v6 never sees it); the new cut keeps it.
    const kit = "In an emergency, go to a vet now and use the kit on the way, not instead of going.";
    expect(passageBody(sourcesFor([passage("q4e6b63")])[0].text)).not.toContain(kit);
    expect(modelSource(passage("q4e6b63")).text).toContain(kit);
  });
});

describe("v8 groundwork, not in the app yet: the live guard", () => {
  const spay = passage("qca693b");
  const sources = [{ label: "FurFriends checked answer", text: `Q: ${spay.q}\nA: ${spay.a}` }];
  const chatLines = allChatLines("Mochi");
  const profile = profileLines(MOCHI, { today: TODAY });

  it("[FR10.3] v8 groundwork, not in the app yet: a reply made only of passage sentences (with their context), chat lines and profile lines passes", () => {
    const reply = [chatLine("comfort", { name: "Mochi" }), profile[0],
      "Cats: Many groups advise spaying or neutering before about 5 months old.", "Benefits include:", "- No heat cycles and no unplanned litters"].join("\n");
    const g = guardReply(reply, { sources, chatLines, profileLines: profile });
    expect(g.ok).toBe(true);
    expect(g.units.map((u) => u.from)).toEqual(["chat", "profile", "passage", "passage", "passage"]);
  });

  it("[FR10.3] v8 groundwork, not in the app yet: one reworded or made-up sentence fails the whole reply, and the question line doesn't count", () => {
    const reworded = "Cats: Most groups advise spaying before about 5 months.";
    expect(guardReply(reworded, { sources, chatLines, profileLines: profile })).toMatchObject({ ok: false, unknown: [reworded] });
    expect(guardReply("Mochi is a 4-month-old female cat, not spayed.", { sources, chatLines, profileLines: profile }).ok).toBe(false);
    expect(guardReply(spay.q, { sources }).ok).toBe(false);   // the "Q:" line isn't a passage sentence
    expect(guardReply("", { sources }).ok).toBe(false);
    // The cut-off end of a passage sent by the live app's word cut is never allowed.
    const cutOff = sourcesFor([passage("qc6c64c")])[0];
    const tail = sentencesOf(passageBody(cutOff.text)).at(-1);
    expect(isCutOff(tail)).toBe(true);
    expect(guardReply(tail, { sources: [cutOff] }).ok).toBe(false);
  });

  it("[FR10.3] v8 groundwork, not in the app yet: sentences are split the same way everywhere, and not after 'No.' before a number", () => {
    expect(sentencesOf("Go slowly. Keep it positive.\n- Trim monthly\n1. Call your vet.")).toEqual(["Go slowly.", "Keep it positive.", "Trim monthly", "Call your vet."]);
    expect(sentencesOf("Executive Order No. 84 (1999) also calls for it. No. Grapes are toxic.")).toEqual(["Executive Order No. 84 (1999) also calls for it.", "No.", "Grapes are toxic."]);
    expect(sentencesOf("The usual age is about 6 to 9 months. Ask your vet.")).toEqual(["The usual age is about 6 to 9 months.", "Ask your vet."]);
  });

  it("[FR10.3] v8 groundwork, not in the app yet: round trip: every sentence of every passage passes with its context and fails without it, every whole passage passes, and so do the chat and profile lines", () => {
    const failures = [];
    let sentences = 0, needContext = 0, listItems = 0, thisThat = 0;
    const leftOut = new Set();
    for (const e of passages) {
      for (const [what, sent] of [["baseline", fullSource(e)], ["model", modelSource(e)]]) {   // what the baseline and the model get
        const units = passageUnits(passageBody(sent.text));
        for (const u of units) {
          const lines = passageLines(units, [u.i]);
          if (!lines.length) { leftOut.add(`${e.id}: ${u.text}`); continue; }   // a ":" line ending its passage (A5 fix)
          if (!guardReply(lines.join("\n"), { sources: [sent] }).ok) failures.push(`${e.id} (${what}): with context: ${u.text}`);
          if (u.needs.length && guardReply(u.text, { sources: [sent] }).ok) failures.push(`${e.id} (${what}): passed without context: ${u.text}`);
        }
        if (units.length && !guardReply(passageLines(units, units.map((u) => u.i)).join("\n"), { sources: [sent] }).ok) failures.push(`${e.id} (${what}): whole passage`);
      }
      const full = passageUnits(passageBody(fullSource(e).text));
      sentences += full.length;
      needContext += full.filter((u) => u.needs.length).length;
      listItems += full.filter((u) => u.list).length;
      thisThat += full.filter((u) => /^(This|These|That)\b/.test(u.text)).length;
    }
    for (const name of ["Mochi", undefined]) for (const line of allChatLines(name)) {
      if (!guardReply(line, { chatLines: allChatLines(name) }).ok) failures.push(`chat line: ${line}`);
    }
    for (const pet of [MOCHI, BANTAY, LOLA, OSCAR, CHOCO]) for (const line of profileLines(pet, { today: TODAY })) {
      if (!guardReply(line, { profileLines: profileLines(pet, { today: TODAY }) }).ok) failures.push(`profile line: ${line}`);
    }
    expect(failures).toEqual([]);
    expect([...leftOut]).toEqual(["gov-52: If you must bring your pet on a flight, here are suggestions to keep your pet safe:"]);
    expect({ sentences, listItems, thisThat }).toEqual({ sentences: 3099, listItems: 857, thisThat: 80 });
    expect(needContext).toBeGreaterThan(900);
  });
});

describe("v8 groundwork, not in the app yet: which sentences are urgent", () => {
  const sheet = readCsv("docs/urgent-lines/urgent-lines.csv").map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.replace(/\r\n?/g, "\n")])));

  it("[FR10.4] v8 groundwork, not in the app yet: every sentence the keywords mark as urgent is on the team's sheet, and the code uses only the marks the team confirmed", () => {
    const marked = new Set();
    for (const e of passages) for (const u of passageUnits(passageBody(fullSource(e).text))) if (URGENT.test(u.text)) marked.add(u.text);
    expect(marked.size).toBe(160);
    expect(sheet.filter((r) => r.keyword).map((r) => r.sentence).sort()).toEqual([...marked].sort());
    // urgentMarks.json is the sheet's confirmed rows (a yes/no and a name): run `npx vite-node scripts/urgent-lines.mjs` after the team edits it.
    const confirmed = sheet.filter((r) => /^(yes|no)$/i.test(r.team_urgent.trim()) && r.checked_by.trim());
    expect(URGENT_MARKS).toEqual(Object.fromEntries(confirmed.map((r) => [r.sentence, /^yes$/i.test(r.team_urgent.trim())])));
  });

  it("[FR10.4] v8 groundwork, not in the app yet: a confirmed mark wins over the keywords, both ways; without one the keywords decide", () => {
    const fact = "Many rat poisons stop the blood from clotting, and bleeding may not show right away.";
    expect(isUrgent(fact, {})).toBe(true);                        // the keyword "right away"
    expect(isUrgent(fact, { [fact]: false })).toBe(false);        // the team says it's a fact, not an instruction
    expect(isUrgent("Keep her warm on the way to the clinic.", { "Keep her warm on the way to the clinic.": true })).toBe(true);
    expect(isUrgent("Go to a vet now.", { [fact]: false })).toBe(true);
  });
});
