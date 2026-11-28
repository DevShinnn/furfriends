import { describe, expect, it } from "vitest";
import { libraryWords, strictCheck, wordForm } from "../src/lib/strictCheck";

/* The strict check of v6's answers (src/lib/strictCheck.js, 2026-11-28). */
const sources = [{ label: "FurFriends first-aid guide: Vomiting", text: "Vomiting. One episode in a bright, adult dog is often minor.\nWhat to do now:\n1. Offer small sips of water.\n2. Call your vet if it happens again." }];

describe("Strict check of v6's answers", () => {
  it("[FR10.3] An answer made only of its passage's words and v6's template words passes", () => {
    const r = strictCheck("This sounds like it could be vomiting. One episode in a bright, adult dog is often minor.\n\nWhat to do now:\n- Offer small sips of water.", sources);
    expect(r).toMatchObject({ ok: true, problems: [] });
  });

  it("[FR10.3] Made-up text is blocked: a word in neither the passages nor the template (the \"Goose\" answers)", () => {
    const r = strictCheck("Vomiting. One episode is often minor.\nGoose now: offer small sips of water.", sources);
    expect(r.ok).toBe(false);
    expect(r.unknown).toEqual(["goose"]);
  });

  it("[FR10.3] The owner's words and the pet's details count as known", () => {
    expect(strictCheck("Simba: offer small sips of water.", sources).ok).toBe(false);
    expect(strictCheck("Simba: offer small sips of water.", sources, { context: "Pet: Simba, a cat" }).ok).toBe(true);
  });

  it("[FR10.3] A line that appears more than twice is blocked; twice is allowed", () => {
    expect(strictCheck("Offer small sips of water.\nOffer small sips of water.", sources).ok).toBe(true);
    const r = strictCheck("Offer small sips of water.\nOffer small sips of water.\n offer small sips of water.", sources);
    expect(r.ok).toBe(false);
    expect(r.problems.join()).toMatch(/line repeated 3 times/);
  });

  it("[FR10.3] Variant 2 (the app's): any word of the whole library, in any form, is allowed; made-up words still aren't", () => {
    const library = libraryWords([{ id: "q1", kind: "qa", q: "Can my dog eat grapes?", a: "No. Grapes and raisins are toxic to dogs.", src: "FurFriends" }]);
    expect(wordForm("vomiting")).toBe(wordForm("vomit"));
    expect(wordForm("dogs")).toBe(wordForm("dog"));
    expect(wordForm("puppies")).toBe("puppy");
    const reply = "Vomiting dogs and raisins: offer small sips of water.";
    expect(strictCheck(reply, sources).unknown).toEqual(["dogs", "raisins"]);   // variant 1: not in what was sent
    expect(strictCheck(reply, sources, { library }).ok).toBe(true);                     // variant 2: in the library
    expect(strictCheck("Goose now: offer small sips of water.", sources, { library }).unknown).toEqual(["goose"]);
  });

  it("[FR10.3] An answer that ends mid-word, or stopped at the length cap, is blocked; a complete line without a full stop is not", () => {
    expect(strictCheck("One episode in a bright, adult dog is often minor. Call your vet if it happ", sources).problems).toEqual(["words not allowed: happ", "cut off mid-word: happ"]);
    expect(strictCheck("One episode in a bright, adult dog is often", sources).ok).toBe(true);
    expect(strictCheck("What to do now:\n- Offer small sips of water", sources).ok).toBe(true);
    expect(strictCheck("Offer small sips of water.", sources, { capped: true }).problems).toEqual(["stopped at the length cap"]);
  });
});
