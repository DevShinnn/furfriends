/* v8 plan, step A1 (2026-11-27): a sheet for the team to tag every library passage by animal: dog, cat, all or other.

     node scripts/animal-tags.mjs     → docs/animal-tags/animal-tags.csv, ai-server/data/passages/mixed_splits.json
                                        and the counts

   The library (public/knowledge/index.json) has 610 entries: 397 passages and 213 other ways of asking for one of
   them (`of`), which share their passage's text and so take its tag. Only the 397 passages are on the sheet.

   Today's tag (`sp`, blank = all pets) comes from four places (scripts/build-knowledge.mjs): a checked answer gets the
   animal its QUESTION names, so "When should I spay or neuter my dog or cat?" is "all" although its answer has a
   "Cats:" part and a "Dogs:" part; CDC/FDA passages take the species column of ai-server/data/passages/gov_guides.csv;
   breeds and first-aid guides take theirs. This script SUGGESTS a tag from the passage's own words and flags what
   needs a closer look. The suggestion is not a tag: a teammate fills team_tag and checked_by. Suggestion rules:
     - breed guide: its species;
     - CDC "Small Mammals" page, or a passage naming only other animals (wildlife, birds...): "other" (added by the
       user 2026-11-27: never sent in a dog's or cat's chat; no passage is removed);
     - separate parts for dogs and for cats ("Cats: ...", "Dogs: ...", "... (dogs)"): "all", flagged "mixed", and split
       (below);
     - names only dogs → dog; only cats → cat; neither → all; both → all, or the one named 3+ times as often (flagged).
   Rows that disagree with today's tag or carry a flag come first (look_first = yes). Running it again keeps what the
   team wrote (team_tag, checked_by, team_note) and prints how many passages are checked.

   Mixed passages are split (user's decision 2026-11-27), with no rewording: the dog split is the passage's own lines
   without the cats' part (a block headed "Cats:" / "Adult cats ...:", or a line "For cats, ..." / "... (cats)"), and
   the cat split the same the other way; lines for both (intro, tips, closing) go into both. Each split keeps the
   original credit (src, url). Its title only swaps "dog or cat" / "pet" for its animal. Each other way of asking goes
   to the split whose animal it names (both if it names neither). The splits are written to
   ai-server/data/passages/mixed_splits.json and put at the top of the sheet as "needs check": nothing uses them until
   a teammate approves each one there (team_tag + checked_by). Until then the original passage stays as it is. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readCsv, toCsv } from "./csv.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const entries = JSON.parse(readFileSync(join(ROOT, "public", "knowledge", "index.json"), "utf8")).entries;
const passages = entries.filter((e) => !e.of);
const phrasings = entries.filter((e) => e.of);

const DOG = /\b(dogs?|pupp(?:y|ies)|pups?|canines?|aspins?)\b/gi;
const CAT = /\b(cats?|kittens?|kitty|kitties|felines?|puspins?)\b/gi;
const NOT_PET_CAT = /\b(big|wild) cats?\b/gi;   // tigers and lions at a tourist attraction
const PET = /\bpets?\b/gi;
const OTHER = /\b(rats?|mice|mouse|hamsters?|gerbils?|guinea pigs?|rabbits?|hedgehogs?|ferrets?|chinchillas?|rodents?|reptiles?|turtles?|tortoises?|lizards?|birds?|poultry|chickens?|ducks?|horses?|livestock|cattle|goats?|fish|amphibians?|frogs?|wild animals?|wildlife|bats?|raccoons?|skunks?|foxes|monkeys?)\b/gi;
const BOTH = /\b(dogs? (?:and|or|&) cats?|cats? (?:and|or|&) dogs?|pupp(?:y|ies) (?:and|or) kittens?|kittens? (?:and|or) pupp(?:y|ies))\b/i;
const WORDS = { dog: "dogs?|pupp(?:y|ies)", cat: "cats?|kittens?" };
// A part for one animal: a heading line ("Cats:", "- Adult dogs (over 1 year): ...") or a line ending "(dogs)".
const part = (kind) => new RegExp(`^\\s*(?:[-*•]\\s*)?(?:for\\s+|adult\\s+|senior\\s+|older\\s+|young\\s+|in\\s+)?(?:${WORDS[kind]})\\b[^:\\n]{0,40}:|\\((?:${WORDS[kind]})\\)[.;,]?\\s*$`, "im");
const count = (re, t) => (t.match(re) || []).length;

function suggest(e) {
  const text = `${e.q}\n${e.a}`;
  const d = count(DOG, text), c = count(CAT, text.replace(NOT_PET_CAT, "")), p = count(PET, text), o = count(OTHER, text);
  const flags = [];
  let tag, why;
  if (e.kind === "breed") { tag = e.sp; why = "breed guide species"; }
  else if (/Small Mammals/.test(e.src)) { tag = "other"; why = "CDC Small Mammals page (rats, hamsters, rabbits...)"; }
  else if (part("dog").test(e.a) && part("cat").test(e.a)) { tag = "all"; why = "separate parts for dogs and for cats"; flags.push("mixed"); }
  else if (!d && !c) { if (o && !p) { tag = "other"; why = "names only other animals"; } else { tag = "all"; why = "names no animal"; } }
  else if (d && !c) { tag = "dog"; why = "names only dogs"; }
  else if (c && !d) { tag = "cat"; why = "names only cats"; }
  else if (BOTH.test(text)) { tag = "all"; why = "says dogs and cats"; }
  else if (d >= 3 * c) { tag = "dog"; why = `names dogs ${d} times, cats ${c}`; flags.push("also names cats"); }
  else if (c >= 3 * d) { tag = "cat"; why = `names cats ${c} times, dogs ${d}`; flags.push("also names dogs"); }
  else { tag = "all"; why = `names dogs ${d} times, cats ${c}`; flags.push("names both"); }
  if (o && tag !== "other" && !/Small Mammals/.test(e.src)) flags.push(`names other animals ${o} times`);
  return { tag, why, flags, d, c };
}

/* ---------------------------------------------------------------- splitting a mixed passage */
const NAMES = { dog: /\b(dogs?|pupp(?:y|ies)|aso|tuta)\b/i, cat: /\b(cats?|kittens?|pusa|kuting)\b/i };
const OTHER_KIND = { dog: "cat", cat: "dog" };
// A line only for one animal: its heading ("Cats:"), "For cats, ..." or "... (cats)", and it doesn't name the other.
const forOnly = (line, kind) => !NAMES[OTHER_KIND[kind]].test(line)
  && (part(kind).test(line) || new RegExp(`^\\s*(?:[-*•]\\s*)?for\\s+(?:${WORDS[kind]})\\b`, "i").test(line));
const titleFor = (q, kind) => q.replace(/\bdog's or cat's\b/gi, `${kind}'s`).replace(/\bdog or cat\b/gi, kind)
  .replace(/\bpet's\b/gi, `${kind}'s`).replace(/\bpet\b/gi, kind);

function splitMixed(e) {
  const blocks = e.a.split(/\n[ \t]*\n/);
  const lines = new Set(e.a.split("\n"));
  return ["dog", "cat"].map((kind) => {
    const other = OTHER_KIND[kind];
    const a = blocks.filter((b) => !forOnly(b.split("\n")[0], other))   // a block headed for the other animal
      .map((b) => b.split("\n").filter((l) => !forOnly(l, other)).join("\n"))
      .filter((b) => b.trim()).join("\n\n");
    for (const l of a.split("\n")) if (!lines.has(l)) throw new Error(`${e.id} ${kind}: a line that isn't in the passage: ${l}`);
    const asks = phrasings.filter((x) => x.of === e.id && (NAMES[kind].test(x.ask) || !NAMES[other].test(x.ask)));
    return { id: `${e.id}-${kind}`, of_passage: e.id, sp: kind, kind: e.kind, cat: e.cat, q: titleFor(e.q, kind), a,
      src: e.src, url: e.url, phrasings: asks.map((x) => ({ id: x.id, ask: x.ask })) };
  });
}

/* ---------------------------------------------------------------- the sheet */
const sheet = join(ROOT, "docs", "animal-tags", "animal-tags.csv");
const team = new Map(existsSync(sheet) ? readCsv(sheet).map((r) => [r.id, r]) : []);
const teamCols = (id) => ({ team_tag: team.get(id)?.team_tag || "", checked_by: team.get(id)?.checked_by || "", team_note: team.get(id)?.team_note || "" });
const splits = [];
const rows = passages.map((e) => {
  const s = suggest(e), current = e.sp || "all";
  const agrees = s.tag === current;
  if (s.flags.includes("mixed")) {
    const made = splitMixed(e);
    splits.push(...made);
    s.flags[s.flags.indexOf("mixed")] = `mixed: split into ${made.map((x) => x.id).join(" and ")}; keep "all" until both are approved`;
  }
  return {
    look_first: !agrees || s.flags.some((f) => !f.startsWith("names other")) ? "yes" : "no",
    id: e.id, kind: e.kind, source: e.src, title: e.q, text: e.a,
    phrasings: phrasings.filter((x) => x.of === e.id).length,
    current_tag: current, suggested_tag: s.tag, agrees: agrees ? "yes" : "no", why: s.why,
    dog_words: s.d, cat_words: s.c, flags: s.flags.join("; "), ...teamCols(e.id),
  };
}).sort((a, b) => (a.look_first === b.look_first ? 0 : a.look_first === "yes" ? -1 : 1));

const splitRows = splits.map((x) => {
  const of = passages.find((e) => e.id === x.of_passage);
  const credit = `${x.src} ${x.url}`, other = OTHER_KIND[x.sp];
  const creditFlag = NAMES[other].test(credit) && !NAMES[x.sp].test(credit) && `the credit kept from ${x.of_passage} is a page about ${other}s (${x.src}, ${x.url})`;
  return {
    look_first: "yes", id: x.id, kind: x.kind, source: x.src, title: x.q, text: x.a, phrasings: x.phrasings.length,
    current_tag: "(new split)", suggested_tag: x.sp, agrees: "", why: `${x.of_passage}'s own lines without the ${OTHER_KIND[x.sp]}s' part`,
    dog_words: count(DOG, `${x.q}\n${x.a}`), cat_words: count(CAT, `${x.q}\n${x.a}`),
    flags: ["needs check: approve with team_tag + checked_by, or say what's wrong in team_note", x.q !== of.q && `title changed from "${of.q}"`, creditFlag].filter(Boolean).join("; "),
    ...teamCols(x.id),
  };
});

mkdirSync(dirname(sheet), { recursive: true });
const columns = ["look_first", "id", "kind", "source", "title", "text", "phrasings", "current_tag", "suggested_tag", "agrees", "why", "dog_words", "cat_words", "flags", "team_tag", "checked_by", "team_note"];
writeFileSync(sheet, toCsv(columns, [...splitRows, ...rows]));
writeFileSync(join(ROOT, "ai-server", "data", "passages", "mixed_splits.json"), JSON.stringify({
  made: "2026-11-27",
  rule: "A mixed passage's own lines without the other animal's part; lines for both go into both; no rewording. Same credit. The title swaps 'dog or cat' / 'pet' for the animal. Other ways of asking go to the split whose animal they name (both if neither).",
  status: "needs check: not used until a teammate approves each split on docs/animal-tags/animal-tags.csv (team_tag + checked_by)",
  splits,
}, null, 1) + "\n");

const tally = (key, list = rows) => list.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] || 0) + 1 }), {});
const changes = rows.filter((r) => r.agrees === "no").reduce((m, r) => ({ ...m, [`${r.current_tag} → ${r.suggested_tag}`]: (m[`${r.current_tag} → ${r.suggested_tag}`] || 0) + 1 }), {});
const checked = (r, tags) => tags.test(r.team_tag.trim()) && r.checked_by.trim();
const summary = {
  entries: entries.length, passages: passages.length, phrasings: phrasings.length,
  currentTag: tally("current_tag"), suggestedTag: tally("suggested_tag"),
  agree: rows.filter((r) => r.agrees === "yes").length, disagree: rows.filter((r) => r.agrees === "no").length, changes,
  mixed: rows.filter((r) => r.flags.startsWith("mixed")).length, splits: splitRows.length,
  alsoNamesOther: rows.filter((r) => /(^|; )(also names|names both)/.test(r.flags)).length,
  namesOtherAnimals: rows.filter((r) => r.flags.includes("names other animals")).length,
  lookFirst: rows.filter((r) => r.look_first === "yes").length,
  checkedByTeam: rows.filter((r) => checked(r, /^(dog|cat|all|other)$/)).length,
  splitsApproved: splitRows.filter((r) => checked(r, /^(dog|cat)$/)).length,
};
console.log(JSON.stringify(summary, null, 1));
console.log("→ docs/animal-tags/animal-tags.csv, ai-server/data/passages/mixed_splits.json");
