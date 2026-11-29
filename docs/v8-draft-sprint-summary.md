# v8-draft sprint: summary (night of 27–28 November 2026)

**Nothing went live.** v6 is still the AI on the website. v8-draft is a test model, saved only in Google Drive and on
the AI computer. The full record, with every decision, is in `docs/ai-v8-plan.md` (Decisions 19).

## What we did

- **Draft animal tags** for all 407 passages, made by a script from each passage's own words, with a reason and an
  "unsure" flag (107 unsure): `docs/animal-tags/draft-tags.csv`. No teammate had confirmed a tag by training time, so
  everything below uses draft tags.
- **Training prompts:** 1,500 real owner questions from the A2 pool, never a test question. In 1,350 the app's search
  found a passage; in 150 it found none. Each question got a simulated pet of the animal it names. The passages'
  sentences were numbered in groups that keep their context together (a list item with its header). Urgent sentences
  were never numbered: code adds them.
- **The teacher**, Qwen2.5-7B-Instruct in 4-bit on Colab's free T4 GPU, picked group numbers for all 1,500 (1 unusable
  reply). It answered "0" (nothing answers) on 486 of the 1,349 prompts that had a passage (36%).
- **The check before training** kept 1,457 and dropped 43: 24 questions naming a dog breed paired with a cat, 18
  no-passage questions where the teacher picked a group anyway, and 1 unusable reply.
- **v8-draft** was trained from Qwen2.5-0.5B-Instruct (the model v6 started from) with v6's settings: 92 steps, about
  10 minutes. It writes group numbers, and code builds the reply from whole library sentences.
- **The baseline** has no trained model: the app's sentence model picks the groups. Its limits were tuned once, on
  training prompts only, and locked (min 0.45, near 0.12, max 3) before its single test run.
- **Tests:** the 99-question benchmark and the 68-prompt pet test, scored by the same script for all three versions
  (v6 from its saved answers), on the full sets and the clean subsets. A blind review sheet of 30 questions (15 from the
  pet test, 15 new real questions) was graded once.

## Results (full sets, counts)

| Benchmark (99) | v6 | Baseline | v8-draft |
|---|---|---|---|
| Answers shown | 58 | 53 | 34 |
| Shown on questions it can answer (66) | 56 | 50 | 34 |
| Shown on questions it can't answer (33) | 2 | 1 | 0 |
| Copy test: answer holds 90%+ of a passage | 48 of 58 | 5 of 53 | 8 of 34 |
| Not backed by a passage (undercounts, see Limits) | 0 | 0 | 0 |
| Wrong credits | 4 | 16 | 6 |
| Wrong animal | 1 | 0 | 0 |

| Pet test (68) | v6 | Baseline | v8-draft |
|---|---|---|---|
| Passed | 66 | 66 | 45 |
| Copy test | 54 of 66 | 1 of 67 | 8 of 46 |
| Wrong credits | 9 | 30 | 6 |
| Wrong animal | 2 | 0 | 0 |

The clean subsets (questions not close to v6's or v7's training, or to the library) show the same pattern. All
numbers are in `ai-server/results/v8draft/eval.json`.

## Grading tally (30 questions, one AI-assisted grader)

| 30 answers each | v6 | Baseline | v8-draft |
|---|---|---|---|
| Correct | 14 | 14 | 9 |
| Partly | 12 | 11 | 7 |
| Wrong | 3 | 5 | 1 |
| Fair "no checked answer" | 1 | 0 | 4 |
| Unfair "no checked answer" | 0 | 0 | 9 |
| Wrong animal | 3 | 0 | 0 |
| Misleading | 7 | 6 | 6 |
| Rated best | 16 | 12 | 7 |

## What it shows

- **The baseline** gives as many correct answers as v6 (14 each) and no wrong-animal answers (v6: 3), and it rarely
  copies whole passages (5 of 53, against v6's 48 of 58). But it has many wrong credits (16 against 4), mostly from
  adding sentences out of a second passage.
- **v8-draft** is rarely wrong when it answers and has few wrong credits, but it's too cautious: 9 unfair "no checked
  answer" of 30, and answers shown on only 34 of the 66 answerable benchmark questions. The caution comes from the
  teacher.
- **Urgent lines:** v8-draft's "0" replies had left out urgent lines, and the grader judged all 7 of them "should show".
  The rule is reverted: urgent lines stay on "0" replies too, as reply rule 3 says. The results above were measured
  before the revert. Whether urgent lines then show up on unrelated questions is to be checked in A6.
- **The go-live bar** is met by neither the baseline nor v8-draft. Both meet the copy test, "not backed" and "wrong
  animal"; both miss "answers shown on questions it can answer" (84.8% or more) and "wrong credits" (4 or fewer);
  v8-draft also misses the pet test (66 or more).

## Limits

- **Draft tags:** no teammate had confirmed any tag. The wrong-animal results depend on them.
- **One grader, AI-assisted,** not two teammates. **No vet review.**
- **30 graded questions** only: small numbers.
- **The teacher's labels** weren't checked by a person, and it looks too strict.
- **54 of the 1,457 training labels may be cut short** by the teacher's 12-token limit (8 end in a comma; in 11 the
  last number is probably a cut-off longer one). See the plan, Decisions 20.
- **"Not backed by a passage" undercounts:** the app's evidence check let through v6 answers with words that are in
  no passage ("Goose now:", "Goosebumps:").
- The results were measured **before the urgent-line rule was reverted**.
- In the blind sheet, v6 can be recognized by its style (it writes its own sentences; the others quote the library).
- **Skipped tonight:** conversations (multi-turn), the model choosing chat lines, the 30 hand-written profiles test,
  the Taglish test, the blind 40, practice questions written by the 7B model, and the two-teammate check (B5).

## Next steps, in order

1. **Confirm the animal tags** in `docs/animal-tags/animal-tags.csv` (`draft-tags.csv` is a starting point; the
   unsure rows first).
2. **Fix the dangling urgent-header bug:** an urgent list header can be shown without its items ("Go to the vet now
   if he:" with nothing under it).
3. **Make the teacher less strict and check its labels:** a teammate reads a sample, especially its "0"s.
   A first try (prompt v2, 28 November) didn't help: on the 40-case development set
   (`ai-server/data/v8draft/teacher_dev40.jsonl`), "0" on cases with a passage went from 15 to 16 of 29, so the old
   prompt and labels stay. Next tries, each measured on the same 40: few-shot examples that include a partial
   answer, and a yes/no question for each group. Tried the same night: few-shot cut the "0"s to 13 of 29 but missed
   the urgent a2-00326; the yes/no prompt was stricter (20 of 29). Neither is a clear win, so no relabeling. Next: a
   diagnostic (do the groups sent for the 11 cases every prompt called "0" contain an answer at all?), then a split
   where search decides whether to answer and the teacher only picks which groups, measured on the 40, with
   a2-00326's urgent groups required.
   - **Search fixes:**
     - the Tagalog "tenga" (ear) isn't translated for search, so "Kinakamot ng pusa ko ang tenga niya" (a2-00129)
       never gets the ear-mites passage;
     - "Dog has severe flea infestation, requiring immediate intervention" (a2-13441) got the passage about a dog's
       flea spot-on put on a cat, not the library's flea passages. With the team tags that passage (tagged `cat`) is no
       longer sent to a dog, but whether search now finds the flea passages hasn't been measured.
     - the 4 diarrhea and vomiting questions where v6 wrote "Goose" headings (a2-09581, a2-01108, a2-03057, a2-03793)
       fall back to "I don't have a checked answer for that yet" when v6's answer is blocked, although the library has
       those topics: the vomiting & diarrhea guide is pinned and sent to v6, but the search reply doesn't use it (plan,
       Decisions 23). In A5, a blocked v6 answer falls back to the baseline's answer instead.
4. **A3 and A4:** rewrite the passages (including the gap list, such as a dog drinking more water than usual) and write
   the chat lines.
5. **A two-teammate grading check,** on a freshly shuffled sheet. The review key and the first graded sheet are in
   the `v8-a5-groundwork` branch, so the new graders shouldn't open them.
   Ready (2026-11-28): **v8-draft-2** was relabeled with the split approach and trained (1,394 examples), and all four
   versions were tested on the same rebuilt prompts and the locked 100 (`ai-server/results/v8draft2/eval.json`; plan,
   Decisions 22). The blind-3 sheet (30 questions, A to D) is in `ai-server/results/v8draft2/`. **It was graded by one person, T1
   (AI-assisted)** (`review-sheet-blind-3-graded-2.csv`). The other sheet (now `docs/simulated/SIMULATED-blind-3-grader.csv`) is AI-simulated and
   only tested the tally, so there is no second grader and no agreement figure to report (plan, Decisions 22,
   corrected 2026-11-29). The key is now in git. **The two-teammate check is still to do.**
6. **Then retrain.**

## Where things are

- Plan and decisions: `docs/ai-v8-plan.md` (Decisions 19)
- Scripts: `scripts/v8draft-prompts.mjs`, `v8draft-replies.mjs`, `v8draft-filter.mjs`, `v8draft-eval.mjs`,
  `v8draft-tally.mjs`; the notebook `ai-server/colab/v8_draft.ipynb`
- Data and results: `ai-server/data/v8draft/`, `ai-server/results/v8draft/` (results, review sheet, key, graded sheet,
  tally)
