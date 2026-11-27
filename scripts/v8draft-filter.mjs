/* v8-draft sprint (2026-11-28), the 01:20 check of the teacher's labels, before training.

     npx vite-node scripts/v8draft-filter.mjs [labels.jsonl]   (default ai-server/data/v8draft/labels.jsonl)
       → ai-server/data/v8draft/drop_ids.txt (put it in the Drive folder before training: cell 6 reads it)
         ai-server/data/v8draft/filter-report.json, and the counts

   An example is dropped when:
   - the teacher's reply isn't usable numbers (cell 6 drops these too);
   - it's a no-passage question and the teacher picked a group (cell 6 drops these too);
   - a passage it was given doesn't match the pet's animal under the tags now: a teammate's confirmed team_tag in
     docs/animal-tags/animal-tags.csv where there is one, the draft tag otherwise (the prompts were made with draft tags);
   - a passage it was given is one of the 5 mixed passages (never, by construction: kept out unless the splits are
     approved, and they weren't when the prompts were made);
   - the reply code builds from its numbers fails the live guard. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readCsv } from "./csv.mjs";
import { maps, parseNumbers, replyFor } from "./v8draft-replies.mjs";
import { BREED_DB } from "../src/lib/breeds.js";
import { withEnglish } from "../src/lib/knowledge.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const D = join(ROOT, "ai-server", "data", "v8draft");
const file = process.argv[2] || join(D, "labels.jsonl");
const labels = readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const team = new Map(readCsv(join(ROOT, "docs/animal-tags/animal-tags.csv")).filter((r) => r.team_tag.trim() && r.checked_by.trim()).map((r) => [r.id, r.team_tag.trim().toLowerCase()]));
const draft = new Map(readCsv(join(ROOT, "docs/animal-tags/draft-tags.csv")).map((r) => [r.id, r.draft_tag]));
const tagOf = (id) => team.get(id) || draft.get(id) || "all";
const MIXED = new Set(["q0c19b6", "q95d19a", "qca693b", "qa9bf28", "qf65362"]);
const SPECIES = { "sim8-bantay": "dog", "sim8-maxi": "dog", "sim8-dodong": "dog", "sim8-lolo": "dog", "sim8-ming": "cat", "sim8-kitkat": "cat", "sim8-tom": "cat", "sim8-sopas": "cat" };

/* The animals a question names, by word or by breed (user's decision 2026-11-28, after a2-11361: a golden retriever
   paired with a cat). Breeds: the app's breed guide (breeds.js, with their other names) and common breed words. */
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (list) => new RegExp(`\\b(${list.filter(Boolean).map((t) => esc(String(t).toLowerCase())).join("|")})\\b`, "i");
const breedsOf = (species) => BREED_DB.filter((b) => b.species === species).flatMap((b) => [b.name, ...(b.aka || [])]);
const DOG = /\b(dogs?|pupp(y|ies)|doggy|doggo|canine|aso|tuta)\b/i, CAT = /\b(cats?|kittens?|kitty|feline|pusa|kuting)\b/i;
const DOG_BREED = words([...breedsOf("Dog"), "retriever", "labrador", "labradoodle", "doodle", "goldendoodle", "terrier", "bulldog", "rottweiler", "husky", "shepherd",
  "spaniel", "schnauzer", "collie", "pitbull", "pit bull", "boxer", "great dane", "mastiff", "shiba", "akita", "doberman", "yorkie", "bichon", "greyhound", "malinois", "chow chow"]);
const CAT_BREED = words([...breedsOf("Cat"), "tabby", "calico"]);
export const animalsNamed = (text) => {
  const t = withEnglish(text || "");
  return { dog: DOG.test(t) || DOG_BREED.test(text || ""), cat: CAT.test(t) || CAT_BREED.test(text || "") };
};
const mismatch = (m) => { const species = SPECIES[m?.pet] || "", n = animalsNamed(m?.question); return !!species && ((species === "cat" && n.dog && !n.cat) || (species === "dog" && n.cat && !n.dog)); };

const why = {}, drop = [], kept = [];
const usedPassages = new Set();
for (const l of labels) {
  const m = maps.get(l.id);
  const numbers = m ? parseNumbers(l.reply, m.groups.length) : null;
  const species = SPECIES[m?.pet] || "";
  let reason = null;
  if (!m) reason = "not a training prompt";
  else if (numbers === null) reason = "teacher's reply wasn't usable numbers";
  else if (m.kind === "nearMiss" && numbers.length) reason = "no-passage question, but the teacher picked a group";
  else if (mismatch(m)) reason = "the question names an animal or breed that isn't the pet's";
  else if (m.passages.some((id) => MIXED.has(id))) reason = "a mixed passage (splits not approved)";
  else if (m.passages.some((id) => tagOf(id) === "other" || (species && ["dog", "cat"].includes(tagOf(id)) && tagOf(id) !== species))) reason = "a passage doesn't match the pet's animal";
  else if (!replyFor(m, numbers).guardOk) reason = "the built reply fails the live guard";
  if (reason) { why[reason] = (why[reason] || 0) + 1; if (!/usable|teacher picked/.test(reason)) drop.push(l.id); continue; }
  kept.push({ id: l.id, kind: m.kind, numbers });
  m.passages.forEach((id) => usedPassages.add(id));
}
const unconfirmed = [...usedPassages].filter((id) => !team.has(id));
const allTrain = [...maps.values()].filter((m) => m.kind === "answer" || m.kind === "nearMiss");
const mismatchAll = allTrain.filter(mismatch);
writeFileSync(join(D, "drop_ids.txt"), drop.join("\n") + (drop.length ? "\n" : ""));
// The teacher, on all its labels (before any drop): unusable replies, "0" on prompts with a passage, "0" on no-passage prompts.
const parsed = labels.map((l) => ({ m: maps.get(l.id), n: maps.get(l.id) ? parseNumbers(l.reply, maps.get(l.id).groups.length) : null })).filter((x) => x.m);
const ans = parsed.filter((x) => x.m.kind === "answer" && x.n !== null), nm = parsed.filter((x) => x.m.kind === "nearMiss" && x.n !== null);
const pct = (a, b) => `${a} of ${b} (${b ? Math.round((1000 * a) / b) / 10 : 0}%)`;
const teacher = {
  unusableReplies: parsed.filter((x) => x.n === null).length,
  zeroOnPromptsWithAPassage: pct(ans.filter((x) => !x.n.length).length, ans.length),
  zeroOnNoPassagePrompts: pct(nm.filter((x) => !x.n.length).length, nm.length),
  groupsPickedWhenNotZero: (() => { const xs = ans.filter((x) => x.n.length).map((x) => x.n.length).sort((a, b) => a - b); return { median: xs[xs.length >> 1], max: xs.at(-1) }; })(),
};
const report = {
  teacher,
  labels: labels.length, kept: kept.length, dropped: labels.length - kept.length, why,
  keptByKind: { withPassage: kept.filter((k) => k.kind === "answer").length, noPassage: kept.filter((k) => k.kind === "nearMiss").length },
  keptAnswerZero: kept.filter((k) => k.kind === "answer" && !k.numbers.length).length,
  tags: { confirmedByTeam: team.size, passagesInKeptExamples: usedPassages.size, ofThemUnconfirmed: unconfirmed.length },
  dropIdsForDrive: drop.length,
  animalOrBreedMismatchInAllPrompts: { prompts: mismatchAll.length, of: allTrain.length, ids: mismatchAll.map((m) => m.id) },
};
writeFileSync(join(D, "filter-report.json"), JSON.stringify(report, null, 1));
console.log(report);
