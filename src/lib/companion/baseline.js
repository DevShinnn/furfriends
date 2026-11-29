/* The baseline answerer in the app (v8 plan A5; redefense plan, Decisions 30): it picks whole library sentences for
   the question; no model writes anything. The same steps as the offline baseline that was measured (Decisions 22:
   scripts/v8draft-prompts.mjs --v8draft2 and scripts/v8draft-replies.mjs baseline):

   1. Animal filter (reply rule 2): only passages tagged for the pet's animal or "all" (team tag where a teammate gave
      one, otherwise the draft tag: animalTags.json, scripts/baseline-tags.mjs). "other" passages and the 5 mixed
      passages are left out, except the 2 whose dog and cat splits are both approved: the split for the animal is used.
   2. Groups: each passage's sentences (sentences.js), grouped so rule 10's context stays together (a list item with
      its header, a "This/These/That ..." sentence with the one before it), within the first 160 words. Urgent
      sentences (send.js isUrgent) are never in a group: they come with every reply from their passage (rule 3).
   3. Picker: the app's sentence model (MiniLM, the same as the search) scores each group against the question. It
      keeps the best group if it scores at least `min`, plus others within `near` of it, up to `max` groups. The limits
      were tuned once on training prompts and locked (ai-server/results/v8draft/baseline-limits.json); never tuned on
      a test.
   4. Reply: the picked groups' sentences and every urgent sentence of those passages, each with what it needs
      (reply.js passageLines), in passage order, one line each. Credits: the passages a line came from (rule 9).
   5. Live guard (guard.js): every line must be a whole sentence of a passage sent, with its context. Otherwise the
      app shows its checked answer instead (the fallback).
   6. Display (displayBlocks, after the guard; 2026-11-30 hand test): the owner sees the same lines in blocks, so the chat
      shows lists as lists (Assistant.jsx Reply): each passage apart, a list with its header, other sentences as a
      paragraph. Two layout changes only, no word changed: a first-aid guide's "Signs: a; b; c" line (written that way
      for the model's input, prompt.js sourceOf) is shown as the guide's own list (emergency.js), and numbered steps
      that aren't 1, 2, 3... (only step 3 picked) lose their number, which no longer counts anything. */
import TAGS from "./animalTags.json";
import { SOURCE_WORDS } from "../prompt";
import { fullSource, isUrgent } from "./send";
import { passageBody, passageUnits } from "./sentences";
import { passageLines } from "./reply";
import { guardReply } from "./guard";
import { GUIDES } from "../emergency";

export const LIMITS = Object.freeze({ min: 0.45, near: 0.12, max: 3 });   // locked 2026-11-27 (baseline-limits.json)
/* How a group is scored (Decisions 34, 2026-11-30): "mean" = the mean of the group's own text and the group with its
   passage's question in front ("<question> <group text>"), so a group that doesn't repeat its topic ("A common schedule
   is: …") still counts as being about it. Chosen on the training prompts with the limits locked (mean F1 against the
   teacher: 0.523 against 0.489 for "group"; scripts/v8draft-replies.mjs compare-scoring). "group" = the group's own text,
   the old baseline. VITE_BASELINE_SCORING switches it (for comparing the two in the app). */
export const SCORING = (import.meta.env?.VITE_BASELINE_SCORING || "mean").toLowerCase();

const MIXED = new Set(TAGS.mixed);
export const tagOf = (id) => TAGS.tags[id] || "all";

/* May this passage be used for a pet of this animal ("" = no animal known)? */
export function allowed(e, species) {
  const id = e.of || e.id;
  if (MIXED.has(id)) return !!TAGS.approvedSplits[id] && (species === "dog" || species === "cat");
  const tag = tagOf(id);
  if (tag === "other") return false;
  return !species || tag === "all" || tag === species;
}
/* A mixed passage with both splits approved is sent as the split for the animal. */
const asSplit = (e, species) => { const s = TAGS.approvedSplits[e.of || e.id]?.[species]; return s ? { ...s, score: e.score } : e; };
/* The list, filtered for the animal, with approved splits swapped in, each passage once. */
export function animalFilter(list, species) {
  const kept = list.filter((e) => allowed(e, species)).map((e) => asSplit(e, species));
  return [...new Map(kept.map((e) => [e.of || e.id, e])).values()];
}

const words = (t) => (t.match(/\S+/g) || []).length;
/* The numbered groups and the urgent sentences of the passages. groups: [{ n, passage, units }]; urgent: [{ passage, units }]. */
export function groupsFor(entries) {
  const groups = [], urgent = [];
  for (const e of entries) {
    const id = e.of || e.id;
    const src = fullSource(e);
    const body = passageBody(src.text);
    const units = passageUnits(body);
    let n = words(src.text) - words(body);
    const keep = new Set();
    for (const u of units) { if (e.kind !== "guide" && keep.size && n + words(u.text) > SOURCE_WORDS) break; n += words(u.text); keep.add(u.i); }
    const urg = units.filter((u) => isUrgent(u.text)).map((u) => u.i);
    if (urg.length) urgent.push({ passage: id, units: urg });
    const root = units.map((u) => u.i);
    const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
    for (const u of units) for (const j of u.needs) root[find(u.i)] = find(j);
    const comps = new Map();
    for (const u of units) if (keep.has(u.i) && !urg.includes(u.i)) comps.set(find(u.i), [...(comps.get(find(u.i)) || []), u.i]);
    for (const members of comps.values()) {
      // A group left with only a header (its items were all urgent) has nothing to pick.
      if (members.every((i) => units.some((u) => u.needs.includes(i)) && /:$/.test(units[i].text)) && members.length === 1) continue;
      groups.push({ n: groups.length + 1, passage: id, units: members, text: passageLines(units, members).join(" "), q: e.q });
    }
  }
  return { groups, urgent };
}

/* The groups the baseline keeps, from their scores [{ n, score }] sorted best first. */
export const pickGroups = (scores, l = LIMITS) =>
  (scores[0]?.score >= l.min ? scores.filter((s, i) => i < l.max && s.score >= scores[0].score - l.near).map((s) => s.n) : []);

const ITEM = /^\s*([-*•]|\d+[.)])\s+/;
const NUMBER = /^\s*(\d+)[.)]\s+/;
/* One passage's reply lines as the owner sees them: blocks of text, each a paragraph or a list (with the line before
   the items as its header), the layout Assistant.jsx Reply shows as a list. */
export function displayBlocks(lines, entry) {
  const g = entry.kind === "guide" ? GUIDES.find((x) => `guide-${x.slug}` === (entry.of || entry.id)) : null;
  const lists = g ? [["Signs", g.signs], ...(g.lists || []).map((l) => [l.title, l.items])] : [];
  const expanded = lines.flatMap((l) => {
    const list = lists.find(([title, items]) => l === `${title}: ${items.join("; ")}`);
    return list ? [`${list[0]}:`, ...list[1].map((x) => `- ${x}`)] : [l];
  });
  const blocks = [];
  for (const l of expanded) {
    const cur = blocks.at(-1);
    if (ITEM.test(l)) {
      if (cur?.list) cur.lines.push(l);
      else {
        const head = cur?.lines.pop();   // the line before the items is their header
        if (cur && !cur.lines.length) blocks.pop();
        blocks.push({ list: true, lines: head === undefined ? [l] : [head, l] });
      }
    } else if (cur && !cur.list) cur.lines.push(l);
    else blocks.push({ list: false, lines: [l] });
  }
  for (const b of blocks.filter((x) => x.list)) {
    const nums = b.lines.filter((l) => ITEM.test(l)).map((l) => l.match(NUMBER)?.[1]);
    if (nums.some(Boolean) && !nums.every((n, k) => Number(n) === k + 1)) b.lines = b.lines.map((l) => l.replace(NUMBER, "- "));
  }
  return blocks.map((b) => b.lines.join("\n"));
}

/* The reply for the picked group numbers: the picked sentences and every urgent sentence of those passages.
   reply: one line each, as the guard checks it; display: the same lines in blocks (displayBlocks). */
export function replyFor(entries, { groups, urgent }, numbers) {
  const picked = groups.filter((g) => numbers.includes(g.n));
  const lines = [], credited = [], blocks = [];
  for (const e of entries) {
    const id = e.of || e.id;
    const units = passageUnits(passageBody(fullSource(e).text));
    const picks = picked.filter((g) => g.passage === id).flatMap((g) => g.units);
    const urg = urgent.find((u) => u.passage === id)?.units || [];
    if (!picks.length && !urg.length) continue;
    const mine = passageLines(units, [...picks, ...urg]);
    lines.push(...mine);
    blocks.push(...displayBlocks(mine, e));
    credited.push(e);
  }
  return { reply: lines.join("\n"), display: blocks.join("\n\n"), credited, shown: picked.length > 0 };
}

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
/* The whole baseline for one question. `embed(text)` gives the sentence model's normalized vector.
   → { reply, display, credited, shown, ok, numbers, scores, guard }. `ok` is false when the app should show its checked answer:
   no group picked, or the guard failed. */
export async function baselineAnswer({ question, entries, embed, limits = LIMITS, scoring = SCORING }) {
  const g = groupsFor(entries);
  const q = await embed(question);
  const scores = [];
  for (const grp of g.groups) {
    const own = dot(q, await embed(grp.text));
    scores.push({ n: grp.n, score: scoring === "group" ? own : (own + dot(q, await embed(`${grp.q} ${grp.text}`))) / 2 });
  }
  scores.sort((a, b) => b.score - a.score);
  const numbers = pickGroups(scores, limits);
  const r = replyFor(entries, g, numbers);
  const guard = r.reply ? guardReply(r.reply, { sources: entries.map(fullSource) }) : { ok: false, unknown: [], missingContext: [], danglingHeaders: [] };
  return { ...r, ok: r.shown && guard.ok, numbers, scores, guard };
}
