import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCsv } from "../scripts/csv.mjs";
import { decodeIndex } from "../src/lib/knowledge.js";

/* A3 text edits (ai-server/data/passages/text_edits.csv): wrong facts or numbers in checked passages, fixed to match
   the credited source after a teammate checked each edit (hard limit 5). Applied by ai-server/apply_text_edits.py. */
const library = decodeIndex(JSON.parse(readFileSync("public/knowledge/index.json", "utf8"))).entries;
const lf = (s) => s.replace(/\r\n?/g, "\n");
const edits = readCsv("ai-server/data/passages/text_edits.csv").map((r) => ({ ...r, before: lf(r.before), after: lf(r.after) }));

describe("A3: checked text edits in the library", () => {
  it("[FR10.3] every text edit was checked by a teammate before it entered the library", () => {
    expect(edits.length).toBe(9);
    for (const e of edits) expect(e.checked_by.trim(), e.passage_ids).not.toBe("");
  });

  it("[FR10.3] each edited passage and all its copies read the checked text", () => {
    for (const e of edits) {
      for (const id of e.passage_ids.split(";").map((x) => x.trim())) {
        const entry = library.find((x) => x.id === id);
        expect(entry, id).toBeTruthy();
        expect(entry.a, id).toBe(e.after);
      }
    }
  });

  it("[FR10.3] no passage still has the old text", () => {
    for (const e of edits) expect(library.some((x) => x.a === e.before), e.passage_ids).toBe(false);
  });

  it("[FR10.3] the wrong numbers are gone", () => {
    const text = library.map((x) => x.a).join("\n");
    for (const old of ["Keep treats under 10% of daily calories.", "6 to 8 weeks and are repeated every 3 to 4 weeks until 16 to 20 weeks",
      "Signs may show 1 to 3 weeks after a bite", "more than 60% have it", "dark brown urine", "within 1 to 3 days, but call",
      "around 7 to 8 years", "your cat's yearly anti-rabies shot", "Electrocution of dogs is banned under RA 9482."]) expect(text, old).not.toContain(old);
  });
});
