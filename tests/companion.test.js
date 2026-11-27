import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guardReply } from "../src/lib/companion/guard";
import { profileLines } from "../src/lib/companion/profile";
import { CHAT_LINES, CHAT_LINES_STATUS, allChatLines, chatLine } from "../src/lib/companion/chatLines";
import { routeMessage } from "../src/lib/companion/route";
import { followUpPlan, lastSentIds, passagesToSend } from "../src/lib/companion/followUp";
import { sentencesOf } from "../src/lib/companion/sentences";
import { SYMPTOM } from "../src/lib/knowledge";
import { BANTAY, CHOCO, LOLA, MOCHI, OSCAR, TWO_PETS } from "./fixtures/companion-profiles";

/* v8 groundwork for step A5 (docs/ai-v8-plan.md): built and tested on its own, NOT used by the app yet. The pets are
   simulated (tests/fixtures/companion-profiles.js) and the chat lines are placeholders until the team's A4 lines. */
const library = JSON.parse(readFileSync("public/knowledge/index.json", "utf8")).entries;
const passage = (id) => library.find((e) => e.id === id);
const user = (content) => ({ role: "user", content });

describe("v8 groundwork, not in the app yet: the profile template", () => {
  it("[FR10.6] v8 groundwork, not in the app yet: the profile line uses only what the record has, and says nothing about what's missing", () => {
    expect(profileLines(MOCHI)).toEqual(["Mochi is a 4-month-old female Puspin cat.", "She weighs 1.8 kg."]);
    expect(profileLines(BANTAY)).toEqual(["Bantay is a 3-year-old male Aspin dog, neutered.", "He weighs 12 kg."]);
    expect(profileLines(LOLA)).toEqual(["Lola is a 13-year-old female Persian cat.", "She weighs 4.1 kg."]);
    // "Mixed" isn't a breed to name, no weight is no weight line, and "an" before "8".
    expect(profileLines(OSCAR)).toEqual(["Oscar is an 8-year-old male dog."]);
    // Nothing known but the name and species: no age, sex, breed, weight, and no "not spayed".
    expect(profileLines(CHOCO)).toEqual(["Choco is a dog."]);
    expect(profileLines(null)).toEqual([]);
  });
});

describe("v8 groundwork, not in the app yet: chat lines", () => {
  it("[FR10.2] v8 groundwork, not in the app yet: every chat line type has at least 3 versions, all marked as placeholders and free of health facts", () => {
    expect(CHAT_LINES_STATUS).toBe("placeholder");
    for (const [type, lines] of Object.entries(CHAT_LINES)) {
      expect(lines.length, type).toBeGreaterThanOrEqual(3);
      for (const line of lines) {
        expect(line.startsWith("[placeholder] "), line).toBe(true);
        expect(SYMPTOM.test(line), `health word in ${line}`).toBe(false);   // reply rule 7
      }
    }
    expect(chatLine("greeting", { name: "Mochi", turn: 0 })).toBe("[placeholder] Hi! How's Mochi today?");
    expect(chatLine("greeting", { name: "Mochi", turn: 1 })).not.toBe(chatLine("greeting", { name: "Mochi", turn: 0 }));
    expect(chatLine("whichPet", {})).toBe("[placeholder] Which pet is this about?");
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

  it("[FR10.4] v8 groundwork, not in the app yet: a vague worry gets a clarifying question, a symptom is searched, grief and panic get comfort and are searched", () => {
    expect(route("she's acting weird")).toMatchObject({ kind: "clarify", chat: ["clarify"], search: false });
    expect(route("she's acting weird and vomiting")).toMatchObject({ kind: "health", search: true });
    expect(route("my dog died this morning")).toMatchObject({ kind: "grief", chat: ["grief"], search: true });
    expect(route("help! my cat is not breathing")).toMatchObject({ kind: "comfort", chat: ["comfort"], search: true });
  });

  it("[FR10.5] v8 groundwork, not in the app yet: a follow-up is searched with the question before it and carries last turn's passages", () => {
    const before = [user("When should I spay my cat?"), { role: "assistant", content: "…", match: { id: "qca693b" } }];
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
    const messages = [user("When should I spay my cat?"), { role: "assistant", content: "…", match: { id: "qca693b" } }, user("is it painful?")];
    const plan = followUpPlan(messages);
    expect(plan.follows).toBe(true);
    expect(plan.carryIds).toEqual(["qca693b"]);
    expect(plan.query).toMatch(/spay/i);   // the app's queryText joins the follow-up to the question before it
    const index = { entries: library };
    const found = [passage("qca693b"), passage("q93dbf2")];
    expect(passagesToSend(index, plan.carryIds, found, 3).map((e) => e.id)).toEqual(["qca693b", "q93dbf2"]);
    // A credited AI answer carries all its sources; a new topic carries nothing.
    expect(lastSentIds([{ role: "assistant", content: "…", sources: [{ id: "a" }, { id: "b" }, { id: "a" }] }])).toEqual(["a", "b"]);
    expect(followUpPlan([user("When should I spay my cat?"), { role: "assistant", content: "…", match: { id: "qca693b" } }, user("How often should I deworm my puppy?")]).carryIds).toEqual([]);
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

  it("[FR10.3] v8 groundwork, not in the app yet: sentences are split the same way everywhere: lines, list items, sentence ends", () => {
    expect(sentencesOf("Go slowly. Keep it positive.\n- Trim monthly\n1. Call your vet.")).toEqual(["Go slowly.", "Keep it positive.", "Trim monthly", "Call your vet."]);
  });
});
