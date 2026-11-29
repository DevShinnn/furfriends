/* The animal filter's data for the app's baseline (src/lib/companion/animalTags.json), from the tag sheets.

     node scripts/baseline-tags.mjs   → src/lib/companion/animalTags.json   (run on v8-a5-groundwork, where the tag sheets are)

   The same rule as the offline baseline (scripts/v8draft-prompts.mjs --v8draft2, Decisions 21-22): a teammate's
   team_tag (with checked_by) where there is one, otherwise the draft tag; "all" when neither. The 5 mixed passages
   are left out, except where both of a passage's splits are approved (team_tag = the split's animal): then the
   split for the pet's animal is sent instead (the split passages themselves are copied in, since they aren't in the
   library index). Re-run after the tag sheets change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readCsv } from "./csv.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const team = new Map(readCsv(join(ROOT, "docs/animal-tags/animal-tags.csv")).filter((r) => r.team_tag.trim() && r.checked_by.trim())
  .map((r) => [r.id, r.team_tag.trim().toLowerCase()]));
const draft = new Map(readCsv(join(ROOT, "docs/animal-tags/draft-tags.csv")).map((r) => [r.id, r.draft_tag.trim().toLowerCase()]));
const MIXED = ["q0c19b6", "q95d19a", "qca693b", "qa9bf28", "qf65362"];
const splits = JSON.parse(readFileSync(join(ROOT, "ai-server/data/passages/mixed_splits.json"), "utf8")).splits;
const approvedSplits = {};
for (const id of MIXED) {
  const two = splits.filter((s) => s.of_passage === id && team.get(s.id) === s.sp);
  if (two.length === 2) approvedSplits[id] = Object.fromEntries(two.map((s) => [s.sp, s]));
}
const tags = Object.fromEntries([...new Set([...draft.keys(), ...team.keys()])].sort().map((id) => [id, team.get(id) || draft.get(id)]));
const out = { made: new Date().toISOString().slice(0, 10), source: "docs/animal-tags/animal-tags.csv (team_tag with checked_by) over draft-tags.csv",
  teamTags: team.size, mixed: MIXED, approvedSplits, tags };
writeFileSync(join(ROOT, "src/lib/companion/animalTags.json"), JSON.stringify(out));
console.log({ tags: Object.keys(tags).length, team: team.size, approvedSplits: Object.keys(approvedSplits) });
