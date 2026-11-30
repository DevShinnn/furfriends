# FurFriends: limitations and recommendations (for the thesis)

As of 2026-11-30. Every number below was measured in this project; where each is recorded is given as
"plan, Decisions N" (`docs/ai-v8-plan.md`) or a file path. FurFriends is a thesis project with no veterinarian. It is
a health-tracking chat companion that explains checked information about the owner's pet. It is not a vet.

## Limitations

### 1. No veterinary review

- No veterinarian reviewed the library, the AI's answers or the app's safety advice. Everything was checked by the
  team, mostly by T1 with AI assistance.
- The app's own cautious advice (for example "go to your vet or the nearest 24-hour clinic now" or "see your vet
  within 24 hours") is the team's guidance, not a vet's.
- Recorded in: plan, "For the thesis" ("There is no vet review, which is reported as a limitation") and
  Decisions 26 (the safety credit's wording: "not from the source and not vet-reviewed").

### 2. The library's Q&As are rewrites, and many lines aren't on their credited page

- **What was checked.** A script compared every line of the 503 passages that credit an outside page with that page
  (4,017 lines). The 22 team Q&As, 25 first-aid guides and 60 breed entries credit no outside page and weren't
  checked.

  | Lines | Government pages (743) | Q&As (3,274) |
  |---|---|---|
  | Found on the page (word for word, close, reworded, or same meaning) | 742 | 1,323 |
  | Too short to judge | 0 | 311 |
  | Flagged | 1 | 1,640 |

- **What the counts mean.** The government passages are the pages' own words. The Q&As were written in plain
  language, so their wording differs from the pages: **123 of the 125 Q&A texts have at least one flagged line.**
- **The review sheet.** 699 rows, sorted by risk: 42 with a number not on the page, 119 safety lines, 538 others.
- **Pages that couldn't be checked.** Three refused the download (DOH Bicol, CAPC, Inquirer: 43 rows). One credited
  link was broken (BAI, missing ".pdf)"); a working link was found and used for checking only.
- **The script makes mistakes both ways.** Its meaning step (all-MiniLM-L6-v2) misses some rewordings: "Sleeping
  more in the day and restless at night" was flagged against the page's "daytime sleeping and nighttime
  restlessness".
- **T1's review of the riskiest lines.** Of the 138 risk 1 and 2 lines the AI checker doubted, T1 decided keep 115,
  fix credit 16, reword to match the source 6, remove 1. One reviewer, AI-assisted.
- Recorded in: plan, Decisions 26; files `docs/a3/source-check-flagged.csv`, `docs/a3/review-risk-1-2.csv`,
  `docs/a3/a3-todo.md`.

### 3. The AI checker was right on about half of a 20-line sample

- **The checker.** The 7B teacher (Qwen2.5-7B-Instruct, 4-bit, on Colab) read each flagged line with the closest
  page text.
  - Verdicts on 656 lines: supported 95, partly 245, not supported 316.
  - On 20 random risk-3 lines it marked "not supported", **T1 found it right on 10 and wrong on 10**. Of the 10 it
    got right, 6 are cautious instructions and 4 are credit fixes.
- **Why it errs.** It saw only excerpts, and these were often page menus, footers or reference lists. By a rough
  text-pattern count, 135 of 656 inputs (21%) had at least one such excerpt. It said "not supported" on 67% of
  those, against 43% of the rest.
- **What that means.** The sample is small, so the checker's verdict alone decides nothing.
- Recorded in: plan, Decisions 26 (the teacher's reading; the accuracy on a sample of 20; why "not supported" isn't
  reliable on its own).

### 4. Credits are per passage, not per line

- The library has one credit per passage. A passage that mixes lines from two sources, or a source's lines with the
  app's own safety advice, shows a single credit for all of them.
- The review found 20 lines that belong to a different source than their passage's credit: 16 from the risk 1–2
  review and 4 from the calibration sample. 117 flagged lines would take the safety credit under the draft rules.
- Per-line credits and the safety credit were **not built** (scope decision 2026-11-29); they are recommendations
  (below).
- Recorded in: plan, Decisions 26 (the edits draft; the scope decision) and Decisions 27; files
  `docs/a3/passage-edits-draft.csv`, `docs/a3/safety-credit-rules.md`.

### 5. Each review had a single grader

- **First blind review.** One grader, AI-assisted, graded 30 questions (v6, the baseline, v8-draft). Correct: v6 14,
  baseline 14, v8-draft 9 of 30.
- **Blind-3.** One grader, T1 (AI-assisted), graded 30 questions with four answers each. Correct: v6 15, baseline
  16, v8-draft 12, v8-draft-2 15 of 30. Unfair no-answers: v8-draft 6, the others 0.
- **No second grader.** A second blind-3 sheet exists, but it is AI-simulated and only tested the tally. There was no
  second grader, so **there is no inter-grader agreement to report.** Comparing the two sheets would compare a
  person with a simulation.
- **Blind-4 had no human graders.** Its only grades are two AI-simulated sets (SIM-1, SIM-2), so go-live condition 3
  (no more wrong or misleading answers than v6 in a blind grading) is **untested**. The go-live decision rests on the
  pet test, the answers shown and the preview, with the simulated tallies reported only as simulated (plan,
  Decisions 35).
- **The source review also had one reviewer.** T1's source-check decisions are one AI-assisted reviewer too.
- Recorded in: plan, Decisions 19 ("The first graded review") and Decisions 22 ("Blind-3 graded by one person: T1
  (AI-assisted)", corrected 2026-11-29); `docs/v8-draft-sprint-summary.md`.

### 6. The simulated grader is practice data and is not counted

- `docs/simulated/` holds made-up grades for 31 AI answers, from two "graders" guessed from word overlap and safety
  flags, plus 12 made-up survey responses. They exist to practise the results tables.
- Blind-3's second sheet is also AI-simulated (`docs/simulated/SIMULATED-blind-3-grader.csv`, checked_by "SIM (AI-simulated grader, not a
  person)"). It only tested that the tally reads two sheets; no second person graded.
- **No person gave these grades, and none of these numbers is reported.** `evaluate.py score` prints a warning on
  any sheet marked SIMULATED.
- Blind-4's only grades are AI-simulated (`docs/simulated/SIMULATED-blind-4-grader-1.csv`, `-2.csv`). Their tallies
  are given in the plan (Decisions 35) labelled SIMULATED, as context for the go-live decision only; they are not a
  result and are never reported as graded by people. In both, the baselines have more wrong (5 vs 2) and misleading
  (9-10 vs 4) answers than v6.
- The practice run did show one thing for the real analysis: 96.8% agreement on safety with Cohen's kappa 0.00 (the
  kappa paradox when almost every answer is "safe"). Report percentage agreement next to kappa.
- Recorded in: `docs/simulated/README.md`; plan, Decisions 22 (blind-3's simulated sheet) and Decisions 27.

### 7. Taglish was not tested

- A test of 20–30 Taglish questions written outside the team was planned and added to the go-live bar before any
  results. **The question file is still empty** (`ai-server/data/a2/taglish_test.csv`, 0 questions).
- The go-live bar row "Taglish questions graded correct" reads "not yet measured" for every version.
- Recorded in: plan, Decisions 7 and the go-live bar.

### 8. v6, the live model, can write made-up text, and the live check only blocks it

- **What was found.** In the blind review, v6's answers to 4 of the locked 100 questions had made-up headings
  ("Goose:", "Goose now:", "Goosebumps:"); one has "Goose" 52 times and is cut off. All 4 passed the app's old check.
- **The live strict check** (on main since 2026-11-28) blocks an answer with a word of 3 or more letters that
  appears nowhere in the library, v6's template phrases or the owner's message and pet details. It also blocks a
  line repeated more than twice, and an answer that stops mid-word or at the length cap.
  - It blocks 11 of the 133 saved v6 answers that were shown: all 4 "Goose" answers and 7 others. The owner gets
    the search answer instead.
  - It catches only words that appear nowhere in the library. A fluent made-up claim built from library words
    passes.
- **Steering v6's words while it writes** (a decoding guard) was tested on 162 prompts and set aside. It removed the
  made-up words and repeated lines, but v6 then built fluent made-up claims from allowed words: 6 answers with
  made-up claims would pass both checks. It wasn't deployed.
- **With the check, v6 misses two of its own go-live targets.** The targets were not lowered.

  | Test | v6 without the check | v6 with the live check | Target |
  |---|---|---|---|
  | Pet test passed (68) | 66 | 63 | 66 or more |
  | Answers shown on questions it can answer (66) | 56 (84.8%) | 52 (78.8%) | 84.8% or more |

- **Other limits of these numbers.** The tests ran on one computer's CPU, one answer per prompt. Owners now wait for
  the whole answer behind the typing dots, because nothing is shown before the check finishes.
- Recorded in: plan, Decisions 22 (what the graders found), Decisions 23 (the strict check, merge, revert),
  Decisions 24 (the decoding guard) and Decisions 25 (the re-run, and why the targets weren't lowered).

### 9. The credited sources disagree on when kitten vaccines start

- The library now says kitten shots start at 2 to 3 months old (qb9e0e6, credited to Merck), following Merck's
  kitten page: "kittens should be vaccinated according to a regular schedule, beginning at 2 to 3 months old".
- Two other kitten passages say 6 to 8 weeks:
  - q17559d, credited to Cornell: "For kittens, the series begins at 6 to 8 weeks …". Cornell's page says "beginning
    at between 6 and 8 weeks of age".
  - qb27a0e, a team-written Q&A: "FVRCP … usually starting at 6 to 8 weeks …".
- So the app can give an owner two different start ages depending on which passage the search finds. Each matches
  its own credited source (qb27a0e has no outside source). The project has no vet to say which applies.
- Recorded in: plan, Decisions 28; `docs/a3/text-edits-for-check.csv` (t04, T1's note).

### 10. AI answers are slow

- On the preview of 2026-11-29, AI answers took **up to about 20 seconds each** (the user's check of 6 questions,
  timed by eye).
- On one computer's CPU, v6 took a median 8.6 s (mean 8.2 s) on 162 saved prompts. Answers v6 ended up not showing
  took a median 10.8 s.
- Since the live check, owners see only the typing dots until v6 has written its whole answer (up to 260 tokens)
  and the check has finished. Nothing appears while it writes.
- Recorded in: plan, Decisions 24 (timings), Decisions 23 (no text before the check) and Decisions 29 (the preview
  timing).

### 11. Other limits found

- **No replacement model meets the go-live bar yet.** v8-draft-2 shows answers on 47 of 66 answerable questions,
  passes 58 of 68 on the pet test and has 10 wrong credits. Recorded in: plan, Decisions 22.
- **The training data is mostly written by an AI from the checked library, and pet profiles are simulated by
  code.** Recorded in: plan, "For the thesis".
- **Pet ages can be out of date.** The age is shown as typed and isn't updated as time passes. Recorded in: plan,
  "Known limits and later improvements".
- **The baseline's picker can prefer a broad group that names the topic over the passage that answers it.** For "How
  often should I deworm my puppy?" the search ranks the deworming passage first (0.982), but the schedule group never
  names its topic and scored 0.430 against 0.729 for the "new puppy" passage's whole list. Scoring each group also with
  its passage's question in front (the mean of both, chosen on training prompts: mean F1 0.523 against 0.489) improved
  the tests slightly (shown on answerable 51 → 52 of 66, wrong credits 16 → 13) but still leaves the schedule out (4th of
  at most 3 groups). The limits are locked and were not re-tuned. The change came from a hand test, with the old
  baseline's offline numbers known. Recorded in: plan, Decisions 32–34.
- **The best trained version, v8-draft-3, doesn't meet the go-live bar:** pet test 58 of 68 (63 needed), shown on
  answerable 52 of 66; it lost the "1,2,3,4" habit but replied "1,4" on 7 prompts with no groups. Recorded in: plan,
  Decisions 33–34.
- **Rule 10 keeps only "This/These/That …" sentences with the one before.** A sentence such as "It's dangerous with
  some poisons and if your pet is drowsy." can be shown without the sentence it refers to. Recorded in: plan,
  Decisions 32.
- **No chat lines are approved yet.** The baseline's line for a question about the other animal ("my cat" in a dog's
  chat) is a placeholder, shown as "[placeholder] …" on the preview. Today's live app answers such a question about the
  animal named, with notes from the selected pet's records. Recorded in: plan, Decisions 32.

- **The baselines' misleading answers come mostly from two habits** (simulated grades only, so not a result):
  sentence fragments that lose their heading, such as "Don't" items shown without the "Don't" ("Trying to straighten or
  splint a leg."), and urgent "go to a vet now" lines on information questions ("Is chocolate dangerous for dogs?").
  In SIM-1's notes these explain 5 of the new baseline's 10 misleading answers; the other 5 are off-topic passages (4)
  or an understated warning (1). Because no person graded blind-4 and the simulated tallies point against the
  baselines, **live v6 with its check stays deployed** and the baseline is not merged. Recorded in: plan, Decisions
  35–36.
- **The live site shows no chat lines.** Main (deployed) has no chat-line code, so no "[placeholder]" line can appear
  there. Recorded in: plan, Decisions 36.

## Recommendations

| # | Recommendation | Numbers behind it | Recorded in |
|---|---|---|---|
| 1 | **A veterinary review** of the library, the safety advice and a sample of AI answers before any real use | No vet so far (limitation 1) | plan, "For the thesis" |
| 2 | **Per-line credits** in the library and the app, so each line shows the source that says it | 20 lines need a different source than their passage's credit (16 + 4) | plan, Decisions 26–27; `docs/a3/passage-edits-draft.csv` |
| 3 | **The "Safety advice: FurFriends team (our own cautious guidance, not from the source and not vet-reviewed)" credit** for the app's cautious instructions, tagged by a fixed rule list checked once | The draft rules tag 23 of the 24 lines T1 put under it, and 117 of 699 flagged lines; 3 open questions (first-aid "don'ts", list items under a heading, the five kinds) | plan, Decisions 26–27; `docs/a3/safety-credit-rules.md` |
| 4 | **Apply the checked text edits**: rewordings that fix a wrong fact or number, and 2 removals, after the team checks them | 10 edits: 8 rewordings (s003, s019, s020, s039, s100, s102, s125, s161) and 2 removals (s012, s021) | plan, Decisions 27; `docs/a3/text-edits-for-check.csv` |
| 5 | **Finish the source check**: save the 3 refused pages by hand and check their 43 lines; replace the BAI link; find an official copy of RA 9482's implementing rules (now a private copy, dev.lawyerly.ph) | 3 pages, 43 sheet rows; 1 broken link | plan, Decisions 26; `docs/a3/a3-todo.md` |
| 6 | **Don't let the AI checker decide alone**: use it only to sort lines for people, and measure it on a larger sample first | Right on 10 of 20; menus or references in 21% of its inputs | plan, Decisions 26 |
| 7 | **A second, independent grader** (not the user, not AI-assisted) for answer quality and the source review, so that agreement can be measured | Each review so far had a single grader (T1, AI-assisted, on blind-3's 30 questions); blind-3's second sheet was AI-simulated, so there is no agreement figure | plan, Decisions 22 |
| 8 | **Run the Taglish test** with 20–30 questions written outside the team, locked before testing | 0 questions written | plan, Decisions 7, go-live bar |
| 9 | **Keep the live check**, keep measuring v6 with it, and keep the original go-live targets | v6 with the check: pet test 63, shown on answerable 52 of 66 | plan, Decisions 23 and 25 |
| 10 | **When v6's answer is blocked, show the baseline's answer** (the passage's own top sentences plus its urgent lines) instead of the search reply | 11 of 133 shown answers blocked; on the 4 "Goose" questions the search reply says "no checked answer" | plan, Decisions 23 (A5 note) |
| 11 | **Fix the search for the 4 diarrhea and vomiting questions** that fall back to "no checked answer" although the library has the topic | 4 questions (a2-09581, a2-01108, a2-03057, a2-03793) | plan, Decisions 23 (A3 note); `docs/v8-draft-sprint-summary.md` |
| 12 | **Don't pursue steering v6's words (the decoding guard)**; a later model should be trained to answer from the passages instead | 6 fluent made-up claims would pass both checks; blocked answers no faster (median 10.8 → 10.9 s) | plan, Decisions 24 |
| 13 | **A birthday field** on pet records, so ages stay current | Ages shown as typed | plan, "Known limits and later improvements" |
| 14 | **Settle conflicting sources with a vet** (first: when kitten vaccines start), and until then show both ages and say they differ | Merck 2 to 3 months (qb9e0e6) against Cornell 6 to 8 weeks (q17559d) and a team Q&A (qb27a0e) | plan, Decisions 28 |
| 15 | **Use the baseline or a v8 model for faster answers**: the baseline picks the passage's own sentences without generating text, and v8 writes only group numbers (labels capped at 12 tokens, against v6's 260), so both should answer much faster than v6. The baseline is now timed through the app's own code on one computer's CPU; **not yet timed in a browser or on a phone** | v6: up to about 20 s on the preview; median 8.6 s on a CPU (162 prompts). Baseline, the app's whole chain (search, filter, picker, reply) in Node on 280 test prompts: median 44 ms, 90% under 108 ms, longest 150 ms with the new scoring (old scoring: median 24–29 ms) (not counting the sentence model's first download) | plan, Decisions 24, 29 and 32 |
| 16 | **The team writes and approves the chat lines** (at least 3 per type), including the new "ask in that animal's chat" type, before the baseline goes live | 0 approved lines; the sheet `docs/chat-lines/chat-lines.csv` is empty | plan, Decisions 32 |
| 17 | **Improve the baseline's picker and rule 10 on training prompts only**, then lock and test again: let the search score count when choosing groups, and keep "It …" sentences with the sentence before. (Scoring groups with their passage's question was done: Decisions 34) | The deworming schedule still left out (4th of at most 3 groups); the "It's dangerous …" line | plan, Decisions 32 and 34 |
| 18 | **Keep list items with their headings**: never show an item of a "Don't" or "Signs" list without its heading line, so an instruction not to do something can't read as advice | 4 of the new baseline's 10 misleading answers in blind-4 (SIM-1, AI-simulated) have a stray fragment, e.g. "Withholding food from a cat for more than a day." | plan, Decisions 36 |
| 19 | **Drop urgent lines on information questions** ("Is chocolate dangerous?", "Can my cat take this?"): show the urgent "go to a vet now" lines only when the owner describes something that has happened | 3 of the new baseline's 10 misleading answers (SIM-1, AI-simulated) open with "go to a vet now" on a question about whether something is dangerous | plan, Decisions 36 |
| 20 | **A two-person, human-graded evaluation** of the deployed version against any replacement, graded blind and independently, with agreement reported, before any go-live decision | Blind-3 had one person (T1, AI-assisted); blind-4 had no person, only two AI-simulated sets; go-live condition 3 is untested | plan, Decisions 30, 35–36 |
