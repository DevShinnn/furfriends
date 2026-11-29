import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { decodeIndex } from "../src/lib/knowledge";
import { LIMITS, allowed, animalFilter, baselineAnswer, groupsFor, pickGroups, replyFor, tagOf } from "../src/lib/companion/baseline";
import { isUrgent } from "../src/lib/companion/send";
import { passageBody, passageUnits } from "../src/lib/companion/sentences";
import { fullSource } from "../src/lib/companion/send";

/* The baseline answerer (src/lib/companion/baseline.js; redefense plan, Decisions 30): whole library sentences picked
   by the app's sentence model, the same steps as the offline baseline that was measured (Decisions 22). That the app's
   module gives the offline run's replies is checked with the real model by scripts/baseline-app-check.mjs. */
const raw = JSON.parse(readFileSync("public/knowledge/index.json", "utf8"));
const index = decodeIndex(raw);
const byId = (id) => index.entries.find((e) => e.id === id);

describe("Baseline: the animal filter (reply rule 2)", () => {
  it("[FR10.3] keeps passages for the pet's animal or all pets, and leaves out the other animal's and 'other'", () => {
    const dogOnly = index.entries.find((e) => !e.of && tagOf(e.id) === "dog");
    const catOnly = index.entries.find((e) => !e.of && tagOf(e.id) === "cat");
    const other = index.entries.find((e) => !e.of && tagOf(e.id) === "other");
    expect(allowed(dogOnly, "dog")).toBe(true);
    expect(allowed(dogOnly, "cat")).toBe(false);
    expect(allowed(catOnly, "dog")).toBe(false);
    if (other) expect(allowed(other, "dog")).toBe(false);
    expect(allowed(dogOnly, "")).toBe(true);   // no animal known: nothing is filtered by animal
  });

  it("[FR10.3] a mixed passage is left out, unless both its splits are approved: then the pet's split is used", () => {
    expect(allowed({ id: "q0c19b6" }, "dog")).toBe(false);   // splits not both approved
    const [split] = animalFilter([{ ...byId("qca693b"), score: 0.7 }], "dog");
    expect(split.id).toBe("qca693b-dog");
    expect(split.score).toBe(0.7);
    expect(animalFilter([byId("qca693b")], "")).toEqual([]);   // no animal: a mixed passage can't be split
  });
});

describe("Baseline: groups, picker and reply", () => {
  const chocolate = byId("q37381b");   // "My dog ate a chocolate bar": urgent lines

  it("[FR10.3] urgent sentences are never in a group; they come with every reply from their passage (rule 3)", () => {
    const { groups, urgent } = groupsFor([chocolate]);
    const units = passageUnits(passageBody(fullSource(chocolate).text));
    const urg = units.filter((u) => isUrgent(u.text)).map((u) => u.i);
    expect(urg.length).toBeGreaterThan(0);
    expect(urgent).toEqual([{ passage: "q37381b", units: urg }]);
    for (const g of groups) for (const i of g.units) expect(urg).not.toContain(i);
    // Picking any one group brings the urgent sentences too.
    const { reply, shown } = replyFor([chocolate], { groups, urgent }, [groups.at(-1).n]);
    expect(shown).toBe(true);
    for (const i of urg) expect(reply).toContain(units[i].text);
  });

  it("[FR10.3] the locked limits: the best group from 0.45, others within 0.12 of it, at most 3", () => {
    expect(LIMITS).toEqual({ min: 0.45, near: 0.12, max: 3 });
    expect(pickGroups([{ n: 1, score: 0.44 }])).toEqual([]);
    expect(pickGroups([{ n: 2, score: 0.6 }, { n: 1, score: 0.5 }, { n: 3, score: 0.47 }])).toEqual([2, 1]);
    expect(pickGroups([{ n: 1, score: 0.7 }, { n: 2, score: 0.69 }, { n: 3, score: 0.68 }, { n: 4, score: 0.67 }])).toEqual([1, 2, 3]);
  });

  it("[FR10.3] a picked reply passes the live guard and credits its passage; nothing scored high enough → not ok", async () => {
    const one = [1, 0];
    const high = await baselineAnswer({ question: "q", entries: [chocolate], embed: async () => one });
    expect(high.ok).toBe(true);
    expect(high.guard.ok).toBe(true);
    expect(high.credited.map((e) => e.id)).toEqual(["q37381b"]);
    expect(high.numbers.length).toBeGreaterThan(0);
    const low = await baselineAnswer({ question: "q", entries: [chocolate], embed: async (t) => (t === "q" ? one : [0, 1]) });
    expect(low.ok).toBe(false);
    expect(low.numbers).toEqual([]);
  });
});

describe("Baseline: what the owner sees (askAssistant end to end, VITE_ANSWERER=baseline)", () => {
  const fixture = JSON.parse(readFileSync("tests/fixtures/retrieval-queries.json", "utf8"));
  const cases = Object.fromEntries(readFileSync("ai-server/data/retrieval_eval.jsonl", "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)).map((c) => [c.id, c]));
  const vectors = new Map(Object.values(fixture.queries).map((x) => [x.q, x.vector]));
  let askAssistant, serverCalls, groupVector;

  beforeAll(async () => {
    // The search model runs in a Web Worker: stored vectors for the search text; the question and group texts get
    // `groupVector(text)`, so a test decides whether the groups score high (picked) or low (the checked answer).
    globalThis.Worker = class {
      postMessage({ id, text }) {
        setTimeout(() => this.onmessage({ data: { id, vector: vectors.get(text) ?? groupVector(text) } }));
      }
    };
    vi.stubGlobal("fetch", async (url, init) => {
      if (String(url).endsWith("knowledge/index.json")) return new Response(JSON.stringify(raw));
      serverCalls.push(init?.body);
      return new Response("should not be called");
    });
    vi.stubEnv("VITE_ANSWERER", "baseline");
    vi.resetModules();
    ({ askAssistant } = await import("../src/lib/assistant"));
  });
  afterAll(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  const ask = (id) => askAssistant({ messages: cases[id].turns.map((content) => ({ role: "user", content })), pet: null });

  it("[FR10.3] the baseline answers on the device from whole passage sentences, credits them, and never calls the server", async () => {
    serverCalls = [];
    const v = fixture.queries.r01.vector;
    groupVector = () => v;   // every group scores 1: the best 3 are picked
    const r = await ask("r01");
    expect(serverCalls).toEqual([]);
    expect(r.picked).toBe(true);
    expect(r.generated).toBeFalsy();
    expect(r.sources.length).toBeGreaterThan(0);
    expect(r.model).toMatch(/^baseline/);
    // Each line of the reply is a sentence of a credited passage (or the app's own advice added after the guard).
    const texts = r.sources.map((s) => index.entries.find((e) => (e.of || e.id) === s.id)?.a || "").join("\n");
    const firstLine = r.reply.split("\n")[0].replace(/^- /, "");
    expect(texts).toContain(firstLine);
  });

  it("[FR10.3] a cat question in a dog's chat gets the other-animal chat line: no cat passage, no note from the dog's records", async () => {
    serverCalls = [];
    groupVector = () => fixture.queries.r01.vector;
    const { demoPets } = await import("../src/lib/demoData");
    const bori = demoPets("t").find((p) => p.name === "Bori");
    const r = await askAssistant({ messages: [{ role: "user", content: "How do I stop my cat from scratching the sofa?" }], pet: bori });
    expect(serverCalls).toEqual([]);
    expect(r.reply).toMatch(/\bcat's chat\b/);
    expect(r.reply).not.toMatch(/Bori's records|scratching post/);
    expect(r.match).toBeNull();
  });

  it("[FR10.3] when no group scores high enough, the owner gets the checked answer (the fallback)", async () => {
    serverCalls = [];
    groupVector = () => new Array(fixture.queries.r01.vector.length).fill(0);   // every group scores 0
    const r = await ask("r01");
    expect(serverCalls).toEqual([]);
    expect(r.picked).toBeFalsy();
    expect(r.reply.length).toBeGreaterThan(0);
    expect(r.match).toBeTruthy();
  });
});

describe("Baseline: what the owner sees, fixes from the 2026-11-30 hand test", () => {
  it("[FR10.3] lists show as lists: a list in its own block with its header, a guide's Signs as the guide's list, a lone step without its number", async () => {
    const { displayBlocks } = await import("../src/lib/companion/baseline");
    const guide = byId("guide-poisoning");
    const lines = ["What to do now:", "3. Call your vet or the nearest 24-hour clinic now and tell them you're on your way.", "Go to a vet now."];
    expect(displayBlocks(lines, guide)).toEqual(["What to do now:\n- Call your vet or the nearest 24-hour clinic now and tell them you're on your way.", "Go to a vet now."]);
    const signs = fullSource(guide).text.split("\n").find((l) => l.startsWith("Signs: "));
    const [block] = displayBlocks([signs], guide);
    expect(block.split("\n")[0]).toBe("Signs:");
    expect(block.split("\n").slice(1).every((l) => l.startsWith("- "))).toBe(true);
    expect(block).not.toContain(";");
    // Steps 1, 2 keep their numbers; plain sentences stay one paragraph; no word is changed.
    const qa = { kind: "qa", id: "x" };
    expect(displayBlocks(["Intro one.", "Intro two.", "Steps:", "1. A", "2. B", "After."], qa)).toEqual(["Intro one.\nIntro two.", "Steps:\n1. A\n2. B", "After."]);
    expect(displayBlocks(["Header line.", "- a", "- b"], qa)).toEqual(["Header line.\n- a\n- b"]);
  });

  it("[FR10.3] a question about scratching the sofa doesn't bring the pet's allergy note; itchy skin still does", async () => {
    const { noteTopics } = await import("../src/lib/petNotes");
    expect(noteTopics("How do I stop my cat from scratching the sofa?")).not.toContain("skin");
    expect(noteTopics("My cat uses the scratching post")).not.toContain("skin");
    expect(noteTopics("My dog keeps scratching his ears")).toContain("skin");
    expect(noteTopics("Bori keeps scratching his skin")).toContain("skin");
  });

  it("[FR10.3] the other-animal chat line names the animal and has no pet name", async () => {
    const { chatLine, NO_NAME_TYPES } = await import("../src/lib/companion/chatLines");
    expect(NO_NAME_TYPES).toContain("otherAnimal");
    const line = chatLine("otherAnimal", { animal: "cat", name: "Bori" });
    expect(line).toMatch(/\bcat\b/);
    expect(line).not.toMatch(/Bori|\{/);
  });
});

describe("Chat lines: no placeholder once a type has approved lines (2026-11-30)", () => {
  it("[FR10.3] a type with an approved line never shows a placeholder, for any turn, pet or loss; types without one keep theirs", async () => {
    const { CHAT_LINES, chatLine, placeholderTypes, allChatLines } = await import("../src/lib/companion/chatLines");
    const approved = Object.fromEntries(Object.keys(CHAT_LINES).map((t) => [t, [{ text: `Approved ${t} line.`, afterLoss: true }]]));
    for (const t of Object.keys(CHAT_LINES)) for (let turn = 0; turn < 6; turn++) for (const grieving of [false, true]) {
      expect(chatLine(t, { name: "Bori", animal: "cat", turn, grieving, approved })).not.toMatch(/placeholder/i);
    }
    expect(placeholderTypes(approved)).toEqual([]);
    expect(allChatLines("Bori", [], approved).some((l) => /placeholder/i.test(l))).toBe(false);
    const one = { otherAnimal: [{ text: "Please ask in your {animal}'s chat.", afterLoss: true }] };
    expect(chatLine("otherAnimal", { animal: "cat", approved: one })).toBe("Please ask in your cat's chat.");
    expect(placeholderTypes(one)).not.toContain("otherAnimal");
    expect(chatLine("greeting", { name: "Bori", approved: one })).toMatch(/^\[placeholder\]/);
  });

  it("[FR10.3] the approved-lines file holds no placeholder text", async () => {
    const approvedFile = JSON.parse(readFileSync("src/lib/companion/chatLinesApproved.json", "utf8"));
    expect(Object.values(approvedFile.lines).flat().some((l) => /placeholder/i.test(l.text))).toBe(false);
  });
});
