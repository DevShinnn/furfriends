/* Prints the app's library (public/knowledge/index.json, decoded as the app does) as JSON, for ai-server/source_check.py.

     node scripts/library-dump.mjs > file.json */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeIndex } from "../src/lib/knowledge.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { entries } = decodeIndex(JSON.parse(readFileSync(join(ROOT, "public/knowledge/index.json"), "utf8")));
process.stdout.write(JSON.stringify(entries.map(({ id, kind, q, a, src, url }) => ({ id, kind, q, a, src, url }))));
