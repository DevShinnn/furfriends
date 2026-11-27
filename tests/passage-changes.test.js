import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCsv } from "../scripts/csv.mjs";
import { sourcesFor } from "../src/lib/prompt";

/* Changes to checked passages that only move a sentence (ai-server/data/passages/passage_changes.csv, v8 plan
   Decisions). Nothing is reworded, and a change is in the library only after a teammate checks it (hard limit 5). */
const library = JSON.parse(readFileSync("public/knowledge/index.json", "utf8")).entries;
// Line breaks inside a cell come back as \r\n after a Windows checkout or an Excel save; the library uses \n.
const changes = readCsv("ai-server/data/passages/passage_changes.csv")
  .map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.replace(/\r\n?/g, "\n")])));
const checked = (c) => /^yes$/i.test(c.team_ok.trim()) && c.checked_by.trim() !== "";

describe("v8: moving a sentence within a checked passage", () => {
  it("[FR10.3] v8: a passage change only moves a sentence, with every word kept", () => {
    expect(changes.length).toBeGreaterThan(0);
    for (const c of changes) {
      expect(c.change, c.id).toBe("move to start");
      expect(c.after.startsWith(`${c.moved_sentence} `), c.id).toBe(true);
      expect(c.before.endsWith(` ${c.moved_sentence}`) || c.before.includes(` ${c.moved_sentence} `), c.id).toBe(true);
      // Without the moved sentence, before and after are the same text.
      expect(c.after.slice(c.moved_sentence.length + 1), c.id).toBe(c.before.replace(` ${c.moved_sentence}`, ""));
    }
  });

  it("[FR10.3] v8: a passage change isn't in the library until a teammate has checked it", () => {
    for (const c of changes) {
      const entry = library.find((e) => e.id === c.id);
      expect(entry, c.id).toBeTruthy();
      if (!checked(c)) {
        expect(c.status, c.id).toBe("needs check");
        expect(entry.a, `${c.id} changed in the library before a teammate checked it`).toBe(c.before);
      } else {
        expect([c.before, c.after], c.id).toContain(entry.a);
      }
    }
  });

  it("[FR10.4] v8: q4e6b63's urgent line is sent to the live AI only once it is moved to the start", () => {
    const c = changes.find((x) => x.id === "q4e6b63");
    const entry = library.find((e) => e.id === "q4e6b63");
    expect(sourcesFor([{ ...entry, a: c.before }])[0].text).not.toContain(c.moved_sentence);   // after the 160-word cut
    expect(sourcesFor([{ ...entry, a: c.after }])[0].text).toContain(c.moved_sentence);
  });
});
