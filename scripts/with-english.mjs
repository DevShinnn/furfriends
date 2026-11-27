/* The app's Taglish-to-English step for search (withEnglish in src/lib/knowledge.js), for Python scripts that compare
   questions the way the app's search sees them (ai-server/a2_questions.py, ai-server/near_copy_check.py).
     echo '["nagsusuka ang pusa ko"]' | node scripts/with-english.mjs   → ["vomiting cat"] (a JSON list in, a JSON list out) */
import { withEnglish } from "../src/lib/knowledge.js";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => process.stdout.write(JSON.stringify(JSON.parse(input).map((t) => withEnglish(t)))));
