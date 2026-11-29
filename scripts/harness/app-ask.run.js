/* What the owner sees, from the app's own code: askAssistant (src/lib/assistant.js) with its search, animal filter,
   evidence check, baseline picker, fallback and pet notes, run in Node with the real sentence model from this
   computer's cache (env.allowRemoteModels = false: nothing is downloaded). Supabase is a fake; the AI server is never
   reached (any call is recorded and refused, so the v6 answerer falls back to the checked answer here).

     HARNESS_IN=<questions.json> HARNESS_OUT=<answers.json> [HARNESS_ANSWERER=baseline|v6] [HARNESS_PICKS=<picks.json>] \
       npx vitest run --config vitest.harness.config.js

   questions.json: [{ id, turns: ["first message", ...], pet: "Bori" | {pet record} | null }] (a name: a demo pet,
                   demoData.js; or a pet object as the app has it, e.g. from scripts/baseline-app-inputs.mjs).
   answers.json:   [{ id, reply, picked, model, sources: [id], match, ms, logs: [console lines], serverCalls, trace }]
                   (trace: the baseline's step, passages, picked group numbers and guarded reply). */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, it, vi } from "vitest";
import { env, pipeline } from "@huggingface/transformers";

vi.mock("../../src/lib/supabase", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "harness" } } }) } },
}));

/* HARNESS_PICKS=<picks.json> (scripts/v8-picks.mjs on v8-a5-groundwork): the app's chain as it is, but the groups come
   from a v8 draft's choice instead of the baseline's picker, matched by passage and sentences. A chosen group the app
   doesn't have (its passage changed since) is left out and counted in trace.unmatched. */
const PICKS = process.env.HARNESS_PICKS ? JSON.parse(readFileSync(process.env.HARNESS_PICKS, "utf8")) : null;
const current = { id: null };
vi.mock("../../src/lib/companion/baseline", async (importOriginal) => {
  const m = await importOriginal();
  if (!PICKS) return m;
  const { guardReply } = await import("../../src/lib/companion/guard");
  const { fullSource } = await import("../../src/lib/companion/send");
  return { ...m, baselineAnswer: async ({ entries }) => {
    const g = m.groupsFor(entries);
    const chosen = PICKS[current.id] || [];
    const key = (x) => `${x.passage}|${x.units.join(",")}`;
    const numbers = chosen.map((c) => g.groups.find((x) => key(x) === key(c))?.n).filter(Boolean);
    current.unmatched = chosen.length - numbers.length;
    const r = m.replyFor(entries, g, numbers);
    const guard = r.reply ? guardReply(r.reply, { sources: entries.map(fullSource) }) : { ok: false, unknown: [], missingContext: [], danglingHeaders: [] };
    return { ...r, ok: r.shown && guard.ok, numbers, scores: [], guard };
  } };
});

const ROOT = resolve(".");
const IN = process.env.HARNESS_IN, OUT = process.env.HARNESS_OUT;
let askAssistant, demoPets, serverCalls = 0;

beforeAll(async () => {
  env.allowRemoteModels = false;
  env.localModelPath = join(ROOT, "node_modules", "@huggingface", "transformers", ".cache") + "/";
  const { EMBED_MODEL, EMBED_OPTIONS } = await import("../../src/lib/knowledge.js");
  const extractor = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
  // The app's Web Worker (embedWorker.js), with the same model and options, in this process.
  globalThis.Worker = class {
    postMessage({ id, text }) {
      extractor(text, EMBED_OPTIONS).then((o) => this.onmessage({ data: { id, vector: Array.from(o.data) } }),
        (e) => this.onmessage({ data: { id, error: String(e) } }));
    }
  };
  const raw = readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8");
  vi.stubGlobal("fetch", async (url) => {
    if (String(url).endsWith("knowledge/index.json")) return new Response(raw);
    serverCalls++;
    throw new Error("harness: no server");
  });
  vi.stubEnv("VITE_ANSWERER", process.env.HARNESS_ANSWERER || "baseline");
  vi.stubEnv("BASE_URL", "/");
  ({ askAssistant } = await import("../../src/lib/assistant.js"));
  ({ demoPets } = await import("../../src/lib/demoData.js"));
});
afterAll(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("answers every question with the app's own code", async () => {
  if (!IN || !OUT) throw new Error("Set HARNESS_IN and HARNESS_OUT.");
  const pets = Object.fromEntries(demoPets("harness").map((p) => [p.name, p]));
  const out = [];
  const logs = [];
  const keep = (...a) => logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  vi.spyOn(console, "info").mockImplementation(keep);
  vi.spyOn(console, "warn").mockImplementation(keep);
  await askAssistant({ messages: [{ role: "user", content: "warm up: dog food" }], pet: null });   // model load, not timed
  for (const q of JSON.parse(readFileSync(IN, "utf8"))) {
    logs.length = 0; serverCalls = 0; current.id = q.id; current.unmatched = 0;
    const t0 = performance.now();
    const r = await askAssistant({ messages: q.turns.map((content) => ({ role: "user", content })), pet: typeof q.pet === "string" ? pets[q.pet] : q.pet || null });
    out.push({ id: q.id, reply: r.reply, picked: !!r.picked, model: r.model, sources: (r.sources || []).map((s) => s.id),
      match: r.match ? { id: r.match.id, q: r.match.q, source: r.match.source } : null, petNotes: r.petNotes || [],
      ms: Math.round(performance.now() - t0), logs: [...logs], serverCalls, trace: r.trace ? { ...r.trace, ...(PICKS ? { unmatched: current.unmatched } : {}) } : null });
  }
  writeFileSync(OUT, JSON.stringify(out, null, 1));
});
