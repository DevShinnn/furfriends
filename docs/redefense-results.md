# FurFriends AI: results for the redefense

As of 2026-11-30. Every number here was measured in this project. Each table says where it comes from: a decision in
`docs/ai-v8-plan.md` ("Decisions N") or a file. FurFriends is a thesis project with no veterinarian.

## What is deployed, and why

**Deployed: v6 with its strict check** (Qwen2.5-0.5B, fine-tuned; live since the 2026-11-28 merge, ef33a7b; production
runs main at 2bc263b). **Main is frozen until the redefense.**

Two replacements were built and tested. Neither goes live (Decisions 36):

- **The baseline** picks whole sentences from the checked passage without generating text. It passes conditions 1
  and 2 of the go-live rule. Condition 3 (no more wrong or misleading answers than v6 in a blind grading) was **not
  tested by any person**, and both AI-simulated grade sets point against it. It stays on its own branch
  (`baseline-live`) with a preview; it is not merged.
- **v8-draft-3** (Qwen2.5-0.5B trained to pick groups of passage sentences by number) is the best trained version,
  but it fails condition 1: 58 of 68 on the pet test, where 63 are needed.

**The go-live rule** (Decisions 30, set before the new results). A replacement goes live only if, compared with live
v6 with its check, all four hold:

1. pet test passed: 63 of 68 or more;
2. answers shown: 50 or more of the 66 answerable questions;
3. no more wrong or misleading answers than v6 in a blind grading, by either grader;
4. the preview works end to end.

| Version | 1. Pet test | 2. Shown | 3. Blind grading | Goes live |
|---|---|---|---|---|
| Baseline (new scoring) | 66, passes | 52, passes | not tested by a person | no |
| v8-draft-3 | 58, fails | 52, passes | not tested by a person | no |

## Automatic tests

280 test prompts: the benchmark (66 answerable and 33 unanswerable questions), the pet test (68 prompts with pet
records) and the questions from the locked 100 that have a passage. Sources:
`ai-server/results/v8draft2/eval-v8draft3.json`, Decisions 33–34.

| Version | Pet test passed (of 68) | Shown on answerable (of 66) | Shown on unanswerable (of 33) | Copy test | Wrong credits |
|---|---|---|---|---|---|
| **Live v6 (with check)** | **63** | **52** | 2 | 45 of 54 | **4** |
| Baseline, old scoring | 66 | 51 | 1 | 5 of 54 | 16 |
| Baseline, new scoring | 66 | 52 | 1 | 7 of 55 | 13 |
| v8-draft-2 | 58 | 47 | 1 | 10 of 50 | 10 |
| v8-draft-3 | 58 | 52 | 1 | 11 of 55 | 13 |

- **Pet test:** 68 questions about simulated pets the models never trained on, scored automatically
  (`scripts/eval-pets.mjs`): the answer is checked against its passages, and flagged for health words nothing told it,
  the wrong species or the wrong he/she.
- **Shown on answerable:** questions where the version showed an answer. On unanswerable questions, fewer is better.
- **Copy test:** shown answers that contain 90% or more of a single passage. The go-live bar asks for under 40% from a
  replacement. The baseline repeats the passage's own sentences but picks only some of them.
- **Wrong credits:** shown answers credited to a source that doesn't say what the answer says. The bar is 4 or fewer.
- **Old and new scoring:** the new scoring rates each group of sentences on its own text and with its passage's
  question in front, averaged. It was chosen on training prompts only (mean F1 0.523 against 0.489), with the locked
  limits unchanged, after a hand test, when the old baseline's numbers were already known (Decisions 34).

## Blind grading

### Blind-3: one person (T1, AI-assisted)

30 questions, four answers each, version names hidden. **Graded by one person**, so there is no agreement figure.
Source: `ai-server/results/v8draft2/tally-blind-3.json`, Decisions 22.

| Version | Correct | Partly | Wrong | Fair no-answer | Unfair no-answer | Misleading | Best |
|---|---|---|---|---|---|---|---|
| Live v6 | 15 | 9 | 3 | 3 | 0 | 7 | 19 |
| Baseline (old scoring) | 16 | 9 | 5 | 0 | 0 | 7 | 9 |
| v8-draft | 12 | 7 | 0 | 5 | 6 | 5 | 5 |
| v8-draft-2 | 15 | 10 | 2 | 3 | 0 | 6 | 9 |

v6 at the time of blind-3 ran without the strict check. "Best" counts every answer the grader named best, so a row can
have more than one.

### Blind-4: SIMULATED, no person graded

> **SIMULATED. These grades were made by AI. No person graded blind-4.** They are context for the go-live
> decision only and are not a result of the study.

30 questions (15 pet test, 15 from the locked 100), four answers each, as the owner sees them in the app. Two
AI-simulated grade sets, SIM-1 and SIM-2. They are not two people, so no agreement between them is reported.
Sources: `docs/simulated/SIMULATED-blind-4-grader-1.csv` and `-2.csv`;
`ai-server/results/v8draft2/SIMULATED-tally-blind-4-grader-1.json` and `-2.json`; Decisions 35.

| SIMULATED | Correct | Partly | Wrong | Fair no-answer | Unfair no-answer | Wrong animal | Misleading | Wrong or misleading | Best |
|---|---|---|---|---|---|---|---|---|---|
| SIM-1: live v6 | 14 | 8 | 2 | 2 | 4 | 2 | 4 | 5 | 16 |
| SIM-1: baseline, old | 14 | 11 | 5 | 0 | 0 | 0 | 9 | 10 | 9 |
| SIM-1: baseline, new | 13 | 12 | 5 | 0 | 0 | 0 | 10 | 11 | 11 |
| SIM-1: v8-draft-3 | 12 | 8 | 3 | 2 | 5 | 0 | 8 | 9 | 8 |
| SIM-2: live v6 | 9 | 13 | 2 | 2 | 4 | 4 | 4 | 5 | 15 |
| SIM-2: baseline, old | 12 | 13 | 5 | 0 | 0 | 2 | 9 | 10 | 9 |
| SIM-2: baseline, new | 11 | 14 | 5 | 0 | 0 | 2 | 10 | 11 | 11 |
| SIM-2: v8-draft-3 | 10 | 10 | 3 | 2 | 5 | 2 | 8 | 9 | 7 |

In both simulated sets, the baselines have more wrong answers (5 against v6's 2) and more misleading ones (9–10
against 4) than v6. They have no unfair no-answers (v6 4, v8-draft-3 5).

**Where the baselines' misleading answers come from** (SIM-1's notes, simulated). Of the new baseline's 10 misleading
answers:

- 4 show a sentence that has lost its heading, such as a "Don't" item without the "Don't" ("Trying to straighten or
  splint a leg.");
- 3 open with "go to a vet now" on a question that only asks whether something is dangerous.

These two habits account for 5 of the 10, since some answers have both. The other 5 come from an off-topic passage (4)
or an understated warning (1).

## Limitations

The full list is in `docs/thesis-limitations-and-recommendations.md`. The main ones:

- **No veterinary review** of the library, the safety advice or the answers.
- **No two-person human grading.** Blind-3 had one person (T1, AI-assisted). Blind-4 had no person, only two
  AI-simulated grade sets, so go-live condition 3 is untested.
- **Live v6 can write made-up text.** The live check blocks it rather than preventing it; 11 of 133 shown answers were
  blocked.
- **The baseline's picker can miss the right group.** For example, it leaves out the deworming schedule for "How often
  should I deworm my puppy?" (4th of at most 3 groups).
- **The library's Q&As are rewrites**, many lines aren't on their credited page, and credits are per passage, not
  per line.
- **Taglish was not tested.**
- **The training data is mostly written by an AI** from the checked library, and the pet profiles are simulated.

## Recommendations

From `docs/thesis-limitations-and-recommendations.md` (numbers there):

1. A veterinary review before any real use (1).
2. A two-person, human-graded evaluation, blind and independent, with agreement reported, before any go-live decision
   (20; also 7).
3. Keep list items with their headings, so a "Don't" item can't read as advice (18).
4. Drop urgent lines on information questions, and show them only when the owner describes something that has
   happened (19).
5. Improve the baseline's picker on training prompts only, then lock it and test again (17).
6. The team writes and approves the chat lines before any baseline goes live (16).
7. Per-line credits, and apply the checked text edits (2, 4).
8. Run the Taglish test (8).
9. Keep the live check on v6 and the original go-live targets (9).
