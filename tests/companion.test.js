import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guardReply } from "../src/lib/companion/guard";
import { profileLines } from "../src/lib/companion/profile";
import { CHAT_LINES, CHAT_LINES_STATUS, allChatLines, chatLine } from "../src/lib/companion/chatLines";
import { routeMessage, saysDied } from "../src/lib/companion/route";
import { followUpPlan, lastSentIds, passagesToSend } from "../src/lib/companion/followUp";
import { isCutOff, passageBody, sentencesOf } from "../src/lib/companion/sentences";
import { SYMPTOM } from "../src/lib/knowledge";
import { sourcesFor } from "../src/lib/prompt";
import { BANTAY, CHOCO, LOLA, MOCHI, OSCAR, TWO_PETS } from "./fixtures/companion-profiles";

/* v8 groundwork for step A5 (docs/ai-v8-plan.md): built and tested on its own, NOT used by the app yet. The pets are
   simulated (tests/fixtures/companion-profiles.js) and the chat lines are placeholders until the team's A4 lines. */
const library = JSON.parse(readFileSync("public/knowledge/index.json", "utf8")).entries;
const splits = JSON.parse(readFileSync("ai-server/data/passages/mixed_splits.json", "utf8")).splits;
const passage = (id) => library.find((e) => e.id === id);
const user = (content) => ({ role: "user", content });
const answer = (id, pet) => ({ role: "assistant", content: "…", match: { id }, petId: pet ? pet.id : null });

describe("v8 groundwork, not in the app yet: the profile template", () => {
  it("[FR10.6] v8 groundwork, not in the app yet: the profile line uses only what the record has, and says nothing about what's missing", () => {
    expect(profileLines(MOCHI)).toEqual(["Mochi is a 4-month-old female Puspin cat.", "She weighs 1.8 kg."]);
    expect(profileLines(BANTAY)).toEqual(["Bantay is a 3-year-old male Aspin dog, neutered.", "He weighs 12 kg."]);
    expect(profileLines(LOLA)).toEqual(["Lola is a 13-year-old female Persian cat.", "She weighs 4.1 kg."]);
    // "Mixed" isn't a breed to name, no weight is no weight line, and "an" before "8".
    expect(profileLines(OSCAR)).toEqual(["Oscar is an 8-year-old male dog."]);
    // Nothing known but the name and species: no age, sex, breed, weight, and never "not spayed".
    expect(profileLines(CHOCO)).toEqual(["Choco is a dog."]);
    expect(profileLines(null)).toEqual([]);
  });
});

describe("v8 groundwork, not in the app yet: chat lines", () => {
  it("[FR10.2] v8 groundwork, not in the app yet: every chat line type has at least 3 versions, all marked as placeholders and free of health facts", () => {
    expect(CHAT_LINES_STATUS).toBe("placeholder");
    for (const type of ["greeting", "thanks", "who", "comfort", "clarify", "whichPet", "outOfScope", "noAnswer", "grief"]) {
      expect(CHAT_LINES[type]?.length, type).toBeGreaterThanOrEqual(3);
    }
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
    for (const died of ["my dog died this morning", "My cat passed away last night, could it have been the lilies?", "We put her to sleep yesterday",
      "We had to put him down last week", "the vet euthanized him", "namatay na yung aso ko"]) {
      expect(saysDied(died), died).toBe(true);
      expect(route(died), died).toMatchObject({ kind: "grief", chat: ["grief"], search: true, grieving: true });
    }
    for (const alive of ["my dog is dying", "help! my cat is not breathing", "She collapsed in the yard", "Is my dog dead?", "he's unconscious and won't wake up"]) {
      expect(saysDied(alive), alive).toBe(false);
      expect(route(alive), alive).toMatchObject({ kind: "comfort", chat: ["comfort"], search: true, grieving: false });
    }
    for (const question of ["Should I put her down?", "When is it time to put him to sleep?", "Do I have to have her euthanized?"]) {
      expect(saysDied(question), question).toBe(false);
      expect(route(question).kind, question).toBe("health");
    }
  });

  it("[FR10.4] v8 groundwork, not in the app yet: once the owner says the pet died, the rest of the chat shows no profile line and no vet-list offer", () => {
    const before = [user("my dog died this morning"), { role: "assistant", content: "…", petId: MOCHI.id }];
    expect(route("hi", undefined, before)).toMatchObject({ kind: "greeting", grieving: true, show: { profile: false, vetList: false } });
    expect(route("could it have been something she ate?", undefined, before)).toMatchObject({ grieving: true, show: { profile: false, vetList: false } });
    expect(route("could it have been something she ate?")).toMatchObject({ grieving: false, show: { profile: true, vetList: true } });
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
    const index = { entries: library };
    const found = [passage("qca693b"), passage("q93dbf2")];
    expect(passagesToSend(index, plan.carryIds, found, 3).map((e) => e.id)).toEqual(["qca693b", "q93dbf2"]);
    // A credited AI answer carries all its sources; a new topic carries nothing.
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
    // An older answer that doesn't record its pet carries nothing.
    expect(followUpPlan([user("How often should I deworm him?"), { role: "assistant", content: "…", match: { id: "q93dbf2" } }, user("is it the same?")], { pet: BANTAY }).carryIds).toEqual([]);
    // Once passages are tagged, the animal filter applies to carried passages as to search results.
    const catsOnly = (e) => e.sp !== "dog";
    expect(passagesToSend({ entries: library }, ["q93dbf2"], [passage("qca693b")], 3, { allow: catsOnly }).map((e) => e.id)).toEqual(["qca693b"]);
  });
});

describe("v8 groundwork, not in the app yet: the live guard", () => {
  const spay = passage("qca693b");
  const sources = [{ label: "FurFriends checked answer", text: `Q: ${spay.q}\nA: ${spay.a}` }];
  const chatLines = allChatLines("Mochi");
  const profile = profileLines(MOCHI);

  it("[FR10.3] v8 groundwork, not in the app yet: a reply made only of passage sentences, approved chat lines and profile lines passes", () => {
    const reply = [chatLine("comfort", { name: "Mochi" }), profile[0],
      "Cats: Many groups advise spaying or neutering before about 5 months old.", "- No heat cycles and no unplanned litters"].join("\n");
    const g = guardReply(reply, { sources, chatLines, profileLines: profile });
    expect(g.ok).toBe(true);
    expect(g.units.map((u) => u.from)).toEqual(["chat", "profile", "passage", "passage"]);
  });

  it("[FR10.3] v8 groundwork, not in the app yet: one reworded or made-up sentence fails the whole reply, and the question line doesn't count", () => {
    const reworded = "Cats: Most groups advise spaying before about 5 months.";
    expect(guardReply(reworded, { sources, chatLines, profileLines: profile })).toMatchObject({ ok: false, unknown: [reworded] });
    expect(guardReply("Mochi is a 4-month-old female cat, not spayed.", { sources, chatLines, profileLines: profile }).ok).toBe(false);
    expect(guardReply(spay.q, { sources }).ok).toBe(false);   // the "Q:" line isn't a passage sentence
    expect(guardReply("", { sources }).ok).toBe(false);
  });

  it("[FR10.3] v8 groundwork, not in the app yet: sentences are split the same way everywhere, and not after 'No.' before a number", () => {
    expect(sentencesOf("Go slowly. Keep it positive.\n- Trim monthly\n1. Call your vet.")).toEqual(["Go slowly.", "Keep it positive.", "Trim monthly", "Call your vet."]);
    expect(sentencesOf("Executive Order No. 84 (1999) also calls for it. No. Grapes are toxic.")).toEqual(["Executive Order No. 84 (1999) also calls for it.", "No.", "Grapes are toxic."]);
    expect(sentencesOf("The usual age is about 6 to 9 months. Ask your vet.")).toEqual(["The usual age is about 6 to 9 months.", "Ask your vet."]);
  });

  it("[FR10.3] v8 groundwork, not in the app yet: round trip: every sentence of every library passage and split, every chat line and the sample profile lines pass the guard on their own, and a passage's sentences pass joined by line breaks", () => {
    const failures = [];
    let checked = 0, cutOff = 0;
    for (const e of [...library.filter((x) => !x.of), ...splits]) {
      const sent = sourcesFor([e])[0];   // the passage exactly as it's sent
      const all = sentencesOf(passageBody(sent.text));
      const units = all.filter((u) => !isCutOff(u));
      cutOff += all.length - units.length;
      for (const u of units) {
        checked++;
        if (!guardReply(u, { sources: [sent] }).ok) failures.push(`${e.id}: ${u}`);
      }
      if (units.length && !guardReply(units.join("\n"), { sources: [sent] }).ok) failures.push(`${e.id}: joined`);
      // The cut-off end of a passage sent at its word limit is never allowed.
      for (const u of all.filter(isCutOff)) if (guardReply(u, { sources: [sent] }).ok) failures.push(`${e.id}: cut-off end allowed: ${u}`);
    }
    for (const name of ["Mochi", undefined]) for (const line of allChatLines(name)) {
      if (!guardReply(line, { chatLines: allChatLines(name) }).ok) failures.push(`chat line: ${line}`);
    }
    for (const pet of [MOCHI, BANTAY, LOLA, OSCAR, CHOCO]) for (const line of profileLines(pet)) {
      if (!guardReply(line, { profileLines: profileLines(pet) }).ok) failures.push(`profile line: ${line}`);
    }
    expect(failures).toEqual([]);
    expect(checked).toBeGreaterThan(3000);   // 407 passages (397 + 10 splits)
    expect(cutOff).toBe(21);                 // passages cut at the word limit when sent: their last, partial sentence
  });
});
