# Prompt: build the v8 pet health companion chat

*Written 2026-11-27. Follow this file step by step. Stop at every checkpoint and wait for the user's OK.*

*This replaces the plan of 2026-11-26. Decisions made while following it are at the end ([Decisions](#decisions)).*

## Your role

You are helping a student team improve the AI chat in their pet health app. You write code, scripts, Colab
notebooks and reports. The user runs Colab. The team checks facts and writes approved text. You never decide
on your own that a step is done: you show the results and wait.

## Where things stand

- The app is a pet health chat. Its AI answers only from a checked library of 610 passages
  (`public/knowledge/index.json`).
- **v6 is live.** It copies whole passages instead of answering: most answers repeat nearly the whole passage.
- **v7 failed.** It reworded passages, then made things up ("ticks" 3 times with no source) and mixed animals
  (gave the dogs' "6 to 9 months" spay age for a female cat). Pet test: 55 of 68 passed, vs 66 of 68 for v6.
- **21 gap questions** in `gap-answers/gap-answers.csv` still need checked answers (0 of 21 filled).
- v6 and v7 results are in `ai-server/README.md` and `ai-server/results/`. The v7 review sheet is in
  `docs/answer-review/`.

## Goal

A chat companion for each owner's pet. It talks about *their* pet, follows the conversation, connects to the
pet's health records, and states only checked facts.

Work in two phases:
- **Phase A (no training):** better library, chat handling in code, and a no-training baseline. This should
  already beat v6.
- **Phase B (training):** train v8 to choose sentences and chat lines. v8 goes live only if it beats both v6
  and the Phase A baseline.

## Hard limits (never break these)

1. **Free only.** The app and the AI run on Vercel's free plan, pet records on Supabase's free plan, and
   training on Colab's free GPU. No paid hosting and no paid APIs.
2. **The live model stays Qwen2.5-0.5B,** the same size as v6.
3. **Health facts come only from the checked library.** Never train on another dataset's answers.
4. **No rewording of facts in replies.** Library sentences are used whole, word for word.
5. **Nothing enters the library unless a teammate has checked it.** You may draft text, but drafts are not
   facts until they're marked checked.
6. **Don't connect to external services** (Supabase, Hugging Face, Vercel) or change data without the user's
   explicit OK for that action.

## How a reply is built

| Part | Comes from | Made by |
|---|---|---|
| Pet details ("Mochi is a 4-month-old female Puspin cat." "She weighed 1.8 kg on 12 November."; see Decisions 15 and 16) | Pet profile and health log | App code (template) |
| Health facts | Checked library | Search + the model's choice (or the baseline's) |
| Chat lines (greetings, comfort, clarifying questions) | Approved chat lines written by the team | The model's choice (or code rules in the baseline) |
| Next step ("Add this to Mochi's vet list?") | Reminders, vet visits, vet list | App code |

The app sends only passages about the pet's animal (or all pets).

## Reply rules

1. Every sentence is one of: a whole sentence from a sent passage, an approved chat line, or a profile
   template.
2. Use only passages about the pet's animal, or about all pets.
3. Urgent lines ("call your vet now") always stay. This rule beats every other rule.
   *Exception (added 2026-11-27, Decisions 18):* when the owner says the pet the chat is about has died, with no
   panic word and no doubt, its urgent lines are left out, because they're written for a living pet. A panic word or
   doubt ("I think he died", "he's not breathing", "is he dead?") is treated as panic, and the urgent lines stay.
4. If no passage covers a health question, say "I don't have a checked answer" and offer to add it to the
   pet's vet list.
5. Pet details come only from the profile and health log. Say nothing about missing details.
6. Never draw a health conclusion that isn't in the passage.
7. Chat lines never contain health facts.
8. If a message is too vague to search, ask one approved clarifying question instead of guessing.
9. Credits name the passage each library sentence came from.
10. *(Added 2026-11-27, Decisions 16.)* A list item comes with its header line, and a sentence starting with "This",
    "These" or "That" comes with the sentence before it, in passage order.

## Approved chat lines

The team writes these in step A4, with **at least 3 versions per type** so replies don't sound robotic.
`{name}` is filled in by code.

| Type | Example |
|---|---|
| Greeting | "Hi! How's {name} today?" |
| Thanks reply | "You're welcome. I hope {name} feels better soon." |
| Who are you | "I'm {name}'s health companion. I answer from a checked pet health library, and I'm not a vet." |
| Comfort | "I'm sorry {name} isn't feeling well." |
| Clarifying question | "What is {name} doing differently: eating, sleeping, walking, or something else?" |
| Which pet | "Which pet is this about?" |
| Out of scope | "I can only help with pet health questions." |
| No checked answer *(added, Decisions 15)* | "I don't have a checked answer for that yet." |
| Grief: one of the owner's pets died *(added, Decisions 15)* | "I'm so sorry about {name}." |
| Grief: another animal died, no `{name}` *(added, Decisions 17)* | "I'm so sorry to hear that." |
| Other pets, after a death when urgent lines are left out; `{others}` is their names *(added, Decisions 18)* | "If you'd like to ask anything about {others}, I'm here." |

Where the team writes them: `docs/chat-lines/chat-lines.csv`, as explained in `docs/team-tasks.md` (task 5).

## Chat handling (app code)

| Owner says | What the app does |
|---|---|
| A health question | Searches the library, after the animal filter |
| A follow-up ("is it serious?", "what about her food?") | Searches with the previous message plus this one, and re-sends last turn's passage |
| "hi", "thanks", "who are you?" | Approved chat line with the pet's name |
| A vague worry ("she's acting weird") | Approved clarifying question |
| Grief or panic | Approved comfort line, plus urgent lines if a passage applies |
| One of the owner's pets died, the selected one or another by name *(Decisions 15–18)* | Grief line with that pet's name. Grief mode in that pet's chat. For the selected pet, urgent lines are left out (rule 3's exception), and if any were, one line inviting questions about the owner's other pets |
| A death said with doubt or a panic word ("I think he died", "he's not breathing") *(Decisions 18)* | Treated as panic: comfort line plus urgent lines. No grief mode |
| Another animal died and nothing is asked *(Decisions 17)* | A kind grief line that names no pet. Never the out-of-scope or "no checked answer" line |
| Owner has several pets | Uses the pet selected in the chat. If none is selected, asks which pet (after a death message is handled) |
| The question names another of the owner's pets ("Should I worry about Mochi?", "Mochi has fleas" in Bantay's chat) *(Decisions 18)* | Answers for that pet: its animal filter, profile line and vet list. Two pets named: asks which pet |

Send the model only the last 1–2 turns, a one- or two-line profile summary, and only the log entries that
matter for the question. Shorter input means faster replies on Vercel's free CPU.

**Live guard:** if any sentence in a reply isn't a sent passage sentence, an approved chat line or the
profile template, show the fallback instead.

## Automatic checks (for training data and the baseline)

- Every sentence is found word for word in a sent passage, the approved chat lines, or the profile template.
- Every passage used matches the pet's animal, or is for all pets.
- Urgent lines in a sent passage (matched by a keyword list) are included. *(Decisions 18:* the team's confirmed marks
  replace the keywords once `docs/urgent-lines/urgent-lines.csv` is checked; left out after the death of the pet the
  chat is about.)
- Every pet detail exists in the profile.
- Credits point to the right passage.
- In follow-ups, the passage used was re-sent from the last turn or found by the combined search.
- *(Added 2026-11-27, Decisions 16.)* Every list item used has its header earlier in the reply, and every
  "This/These/That" sentence has the sentence before it (also checked by the live guard).

Rules 4, 6 and 8 can't be fully checked by code. The team checks them by hand.

## Data sources

Use other datasets for **questions only**.

| Source | What to take | Licence |
|---|---|---|
| Big Red Bark (huggingface.co/datasets/Sr523/big-red-bark-chat-evaluation, Cornell) | Real owner questions, after filtering. Follow-up messages are used only as wording examples for second turns | MIT |
| LoTTE, lifestyle part (huggingface.co/datasets/colbertv2/lotte) | Pet health questions, after filtering out parenting and pure behaviour questions | Apache 2.0 (questions from Stack Exchange, which requires credit) |
| Pet Health Symptoms (huggingface.co/datasets/karenwky/pet-health-symptoms-dataset) | Dog and cat "owner observation" lines only | MIT (AI-generated) |
| The team's 382 questions | All | Ours |
| Public pet insurance reports | Common-condition lists, to check coverage | Cited only |

**Don't use:** any dataset's answers, the Veterinary-Med dataset (non-commercial, gated, aimed at vets), or
ready-made vet models (vetgpt-2-7b, viggoVet, PetBERT).

## Phase A: no training

| # | Step | Who | Checkpoint |
|---|---|---|---|
| A1 | Tag every library passage by animal (dog, cat, all). Redefine the copy test as "answer contains 90%+ of the passage", and recompute v6 and v7 with it | Team tags, Claude scripts | All 610 tagged. New v6/v7 numbers shown |
| A2 | Gather real questions from all sources. Remove: non-English, vet and clinical questions, writing requests, other animals, very long questions, redacted records, duplicates, and anything close to test questions. Keep 100 real questions aside as a new test. Tag topics, count the real-life mix, and list common topics with no passage | Claude | Counts per source, topic table, gap list |
| A3 | Rewrite library passages into short, plain, owner-friendly sentences, and write passages for the gap topics and the 21 gap questions. Claude may draft. A teammate checks and marks every passage before it's used | Team, Claude drafts | Number of passages rewritten and checked |
| A4 | Write the approved chat lines, at least 3 per type | Team | Full list approved |
| A5 | Build in the app: animal filter, profile lines, chat handling, follow-up search, vet list, live guard, and the **baseline** (the app's search scores each passage sentence and keeps the top few plus urgent lines) | Claude | Runs on a Vercel preview |
| A6 | Test the baseline against v6 on: the 99 benchmark questions, the 68-question pet test, the 100 new real questions (team-graded), 30 hand-written profiles, and 30 hand-written conversations (3–5 turns) | Claude, team | Results table. **The user decides** whether the baseline goes live and whether Phase B starts |

## Phase B: training v8

| # | Step | Who | Checkpoint |
|---|---|---|---|
| B1 | Build the Colab teacher notebook. The teacher is one named Qwen model (7–8B, Apache 2.0, exact version recorded), loaded in 4-bit. It reads the conversation, the profile, the numbered passage sentences and the numbered chat lines, and replies with numbers only. Code builds the reply. Test on 20 cases (cats, dogs, no-answer, urgent, follow-ups, chat-only) | Claude, then user runs it | User and Claude read the 20 replies together |
| B2 | The teacher writes dummy questions and conversations from library passages, weighted by the topic mix from A2 (mix below). Throw out ones that copy passage wording, are close to a test question, or can't be answered from their own passage | User runs Colab, Claude filters | Counts kept and dropped. 50 samples read |
| B3 | Write the profile generator: 20–30 simulated profiles in the same fields as the Supabase pet records, random names swapped in by code, realistic health logs, some multi-pet owners, some empty logs, some missing details | Claude | 50 sample pairs look right |
| B4 | The teacher picks numbers for all examples. Code builds and checks the replies. Progress saves to Google Drive so a dropped session can resume | User runs Colab, Claude filters | Counts kept and dropped, and why |
| B5 | Two teammates both check the same 100 replies with the v7 review sheet: 25 cat, 25 dog, 15 follow-up, 10 no-answer, 10 urgent, 10 chat-only, 5 conflict or empty profile | Team | More than 5 wrong: fix the rules and redo B4. Report where the teammates disagreed |
| B6 | Timed run on about 200 examples. Then train v8 on about 3,000 examples and on the full set, from base Qwen2.5-0.5B, saving to Drive | User on Colab | Both finish |
| B7 | Test the baseline, v6, v7 and both v8 versions on the same tests as A6 | Claude, team | The go-live bar |
| B8 | Go live: Hugging Face upload, Vercel preview, merge on the user's OK. Keep v6 and the baseline ready to switch back | User and Claude | The user's OK |

**Dummy data mix (a proposal)**

| Type | Share |
|---|---|
| Single question | about 52% |
| 2–4 turn conversations | about 30% |
| Chat only: greetings, thanks, vague worries, clarifying questions | about 9% |
| "No checked answer" (today's share: 92 of 990) | about 9% |

Target size: about 7,000 examples (about 6,000 dummy questions and conversations, about 1,000 chat-only and
no-answer, plus real questions that match a passage). If the 3,000 version is as good as the full set, stop
adding data.

## Go-live bar

Set before seeing results. Targets can be changed before testing starts. Report counts and percentages.

*The targets are the original ones and were **not lowered** (user's decision, 2026-11-29, Decisions 25). "v6 (live)"
is v6 as measured when the bar was set, without the strict check; the last column compares with live v6 as it runs
today, with the check (Decisions 25).*

| Test | v6 (live) | v7 | Baseline and v8 must reach | vs live v6 (with check) |
|---|---|---|---|---|
| Pet test passed (68) | 66 (97.1%) | 55 (80.9%) | 66 or more | 63 (92.6%) |
| Answers containing 90%+ of the passage (benchmark, AI answers shown; see Decisions 4) | 48 of 58 (82.8%) | 3 of 56 (5.4%) | under 40% | 45 of 54 (83.3%) |
| AI answers shown on questions it can answer | 84.8% | 81.8% | 84.8% or more | 52 of 66 (78.8%) |
| Answers not backed by a passage | 0 | 0 | 0 | 0 |
| Wrong credits | 4 | 8 | 4 or fewer | 4 |
| Made-up details | 0 | 3 | 0 | 0 |
| Wrong-animal facts | — | 1 or more | 0 | — |
| Wrong pet details | — | — | 0 | — |
| Health conclusions not in the passage | — | — | 0 | — |
| Health facts inside chat lines | — | — | 0 | — |
| Follow-ups answered from the right passage (30 conversations) | — | — | 90% or more | — |
| Clarifying question asked when needed (team-graded) | — | — | 90% or more | — |
| 100 new real questions graded correct | — | — | at least as many as v6 | 5 shown (not graded) |
| Taglish questions graded correct (20–30, written outside the team; Decisions 7) | not yet measured | not yet measured | at least as many as v6 | — |
| v8 only: beats the baseline | — | — | on the pet test, the 100 new questions and the conversations | — |

## How to work

- Stop at every checkpoint. Show the results, then wait for the user's OK.
- Report numbers as counts, not just percentages, and say how each number was measured.
- Write down every decision (rules, chat lines, test sets, teacher model version) in the repo, so the thesis
  can cite it.
- If a step can't be done within the free limits, say so and suggest a free alternative. Don't switch to a
  paid service.
- If results contradict this plan, stop and tell the user rather than working around it.

## Still unknown

- How many real questions survive filtering and match a passage (A2).
- How many library passages the team can rewrite and check in time (A3).
- Whether the baseline is already good enough (A6).
- How well a 0.5B model follows conversations with only 1–2 turns of history (B7).
- How long training takes, and whether more data helps (B6).

## For the thesis

- List each dataset with its licence: Big Red Bark (MIT, Cornell), LoTTE (Apache 2.0, questions from Stack
  Exchange), Pet Health Symptoms (MIT, AI-generated). Say only their questions were used.
- Report Phase A (library and code) and Phase B (training) separately, so it's clear what each added.
- Say the training data was mostly dummy questions and conversations written by an AI from the checked
  library, weighted by real-life topic frequency, and that pet profiles were simulated by code.
- Say code checked every training reply and the team checked a sample.
- There is no vet review, which is reported as a limitation. Describe the app as a health-tracking chat
  companion that explains checked information about the owner's pet, not as a vet.

## Known limits and later improvements

*(Added 2026-11-27, Decisions 17.)*

**Known limit: pet ages can be out of date.** The profile line says the age exactly as the owner typed it (years
and months). Nothing updates it as time passes, so a "4-month-old" kitten stays 4 months old until the owner edits it.
This follows the reply rules (pet details come only from the profile), but the detail can be stale.

**Later app improvements, not part of v8.** Both change the Supabase pet records, so each needs the user's OK first:

1. **A birthday field** on pet records, so the age is worked out each day instead of typed in.
2. **A "passed away" mark** on pet records, so a grieving owner never gets "How's Bantay today?" in a new chat. Today
   grief mode lasts only as long as the messages the app has.

## Decisions

Made by the user while following this plan. Each one names the files that hold it.

**2026-11-27, at the A1 checkpoint**

1. **Library size.** The "610 passages" are 610 entries in `public/knowledge/index.json`: **397 passages** and
   **213 other ways of asking** for one of them (entries with `of`). The other ways of asking share their passage's
   text and take its tag, so the team tags 397 passages.
2. **Animal tags: `dog`, `cat`, `all`, `other`.** `other` means the advice is only for other animals (the CDC Small
   Mammals page, wildlife) and is never sent in a dog's or cat's chat. No passage is removed: removing would change
   what the live v6 can answer, and the passages may be wanted if the app ever supports other animals. The team tags
   **by who the advice applies to, not which animal is mentioned**. Script and sheet: `node scripts/animal-tags.mjs`
   → `docs/animal-tags/animal-tags.csv` (how to: `docs/animal-tags/README.md`). Suggested tags: 129 dog, 81 cat,
   158 all, 29 other; 47 differ from today's tag. Checked by the team: 0 of 397 so far.
3. **Mixed passages are split in A1, not A3.** 5 passages have separate parts for dogs and cats (among them the spay
   passage `qca693b` behind v7's worst error). Split rule, no rewording: a split is the passage's own lines without
   the other animal's part (its "Cats:"/"Dogs:" block, or a "For cats, ..." line); lines for both go into both
   splits; each split keeps the original credit; the title only swaps "dog or cat" / "pet" for the animal; each other
   way of asking goes to the split whose animal it names. The 10 splits are in
   `ai-server/data/passages/mixed_splits.json` and at the top of the tagging sheet as "needs check". A teammate must
   approve all of them before they're used. Until then the original passages stay as they are.
4. **Copy test.** An answer **contains a passage** when it holds 90%+ of the 5-word runs of one passage it was sent
   (the passage as sent, without its "Q:" line or CDC heading). Code: `scripts/copy-share.mjs` (`passageShare`), in
   `npm run eval:retrieval` as `containsPassage`. Re-scored on the saved answers with `node scripts/copy-test.mjs` →
   `ai-server/results/copy-test-a1.json`:

   | Test | v6 | v7 |
   |---|---|---|
   | Benchmark, AI answers shown | 48 of 58 (82.8%) | 3 of 56 (5.4%) |
   | Pet test, answers accepted | 54 of 66 (81.8%) | 6 of 55 (10.9%) |

   Known limit: an answer that copies a first-aid guide's steps word for word but leaves out its "Signs:" and
   "Common poisons:" lists isn't counted. That is 7 of the 10 v6 benchmark answers it doesn't flag.
   **Locked (user's decision, 2026-11-27): this definition, with no second rule.** A rule for "the passage's opening,
   in order, cut off by the length cap" was tested on the same answers and added 0 in all four runs: no v6 benchmark
   answer reached the 260-token cap, and the 2 v6 pet-test answers that did are two passages pasted back to back.
   Ignoring list numbers gave the same counts, and counting sentences instead of words gave fewer (v6 43 of 58). The
   limit can't change a go-live call: v6 is far above the 40% bar, and for the baseline and v8, giving a first-aid
   guide's steps without its lists is often the right answer. In A6 and B7, each version's **median share of the
   passage per answer** is also reported, as a supporting number, not a target. It shows partial copying the 90% test
   misses. Both `npm run eval:retrieval` and `npm run eval:pets` report it (`medianPassageShare`), and the pet test now
   reports `containsPassage` too. Checked on the saved answers: benchmark v6 1.00, v7 0.55; pet test v6 1.00, v7 0.53.
5. **Pet-test results with the second try** (the 66 of 68 and 55 of 68 above) were only in a temporary folder. They
   are now in `ai-server/results/pets/`: `pets-eval-v6final.json`, `pets-eval-v7final.json`, the answers
   `answers-v6final.jsonl`, `answers-v7final.jsonl`, and the prompts they answered, `pets-full-final.jsonl`.
6. **A2 starts while the team tags.** Gathering, filtering, choosing the 100 test questions and counting topics
   don't depend on the tags. The "matches a passage" counts and the gap list are run last, once tags and splits are
   final, and A2's checkpoint follows them.

**2026-11-27, during A2**

Code: `python ai-server/a2_questions.py fetch` and `build`. Sources, pinned versions, licences, the Stack Exchange
credit for the LoTTE questions and the screening definition: `ai-server/data/a2/README.md`. Counts:
`ai-server/data/a2/report.json`.

7. **The team's Tagalog/Taglish questions are kept.** The non-English rule applies only to the public datasets (it
   was meant to remove foreign-language noise there). The team's questions are what this app's users type, so they
   stay in the pool, tagged `lang: "tl"` (65 of the 382). Replies stay in English because they're library sentences.
   All questions are now compared the way the app's search sees them: Taglish words are turned into English first
   (`withEnglish`, through `scripts/with-english.mjs`). After that, 4 Taglish questions are near-copies of a test
   question and 3 are duplicates; **57 are kept**.
   **The small Taglish test for A6 is written outside the team** (decided later the same day). The team's Taglish
   questions can't be the test: 47 of the 57 are word for word the library's own "other ways of asking" (indexed by
   search), so search would only find its own entries. New questions from the team would sound like those phrasings,
   and a leave-one-out index would still test team-written Taglish. So 20–30 questions are written by Taglish-speaking
   dog or cat owners outside the core team (classmates, friends, family), or, if that isn't possible, by teammates who
   didn't write the alternate phrasings. They get a neutral prompt ("Ask about your dog's or cat's health the way
   you'd type it in a chat") and no access to the library. Questions with no checked answer are fine. The set goes in
   `ai-server/data/a2/taglish_test.csv` (instructions in `ai-server/data/a2/README.md`). It is locked before A5, never
   added to the library or training, and treated as test questions by `a2_questions.py build`. At A6 the near-copy
   check is run again against the final library. Go-live bar row added before any results: "Taglish questions graded
   correct: at least as many as v6". 0 questions so far.
8. **The new 100-question test is screened.** The definition of a standalone owner question was written before
   screening (`ai-server/data/a2/README.md`). The real questions are taken in one random order (seed 2026). One marked
   `replace` is skipped for the next, until 100 are in, and nothing within cosine 0.85 of the final 100 is used
   elsewhere (21 questions dropped for that). Claude marked the first 158: **58 replaced** (29 follow-ups, 10
   vet-level, 6 unclear, 5 off-topic, 4 writing requests, 4 chat lines) and 100 kept. The team confirms every mark in
   `ai-server/data/a2/test_screen.csv` (0 confirmed so far). Screening is finished before any version answers the
   test. All 100 come from Big Red Bark, because LoTTE has only 72 pet questions left after filtering.
9. **Near-copies of test questions in v6's and v7's training.** `python ai-server/near_copy_check.py` →
   `ai-server/results/near-copies.json`: cosine ≥ 0.85, with the same comparison as above, against every training
   example of `rag_train_v6.jsonl` (505 different questions) and `rag_train_v7.jsonl` (472).

   | Test | Near-copy in v6 training | In v7 training | Clean (in neither) | Near a library phrasing | Near a checked Q&A's question | Near either | Clean and not near the library |
   |---|---|---|---|---|---|---|---|
   | Benchmark, 99 scored | 22 | 23 | 76 | 9 | 24 | 28 | 69 |
   | Pet test, 68 prompts (32 different questions) | 18 | 19 | 49 (21 questions) | 9 | 24 | 28 | 40 |
   | Accuracy test, 31 (`data/test.jsonl`) | 4 | 5 | 26 | 0 | 1 | 1 | 26 |

   In A6 each test is reported on the full set and the clean subset side by side (`cleanIds` in near-copies.json).
   The go-live bar stays on the full sets, as written. v8 is clean by construction, because B2 and B4 filter out
   near-copies.
   **The library columns** (user's decisions, later the same day) count test questions within 0.85 of the library's
   own questions, defined in near-copies.json (`libraryDefinitions`). A *library phrasing* is one of the 204 "other
   ways of asking" (entries with `ask`, many written by the team). A *checked Q&A's question* is the `q` of one of the
   147 checked Q&As (kind `qa`). Search indexes both: each entry is searched by its `ask` or `q`, its keys and the
   start of its answer (`searchText` in `src/lib/knowledge.js`). So both raise search scores, for every version alike.
   The last column leaves out near-copies of training **and of both library kinds** (it was "clean and no library
   phrasing" before, and left out phrasings only). Reported beside the clean subsets, with no change to the bar.
   **The benchmark and the pet test both show 9 and 24 by coincidence, not a reused list.** The matching IDs, per test,
   are in near-copies.json (`libraryMatches`). The pet test's 68 prompts repeat 32 questions across pets, so its 9
   phrasing matches are 4 different questions (y2 ×4, H20 ×3, t06, t07). The benchmark's 9 are 9 different questions
   (r12, r14, r18, r27, r28, t06, t07, m01, w06). Only t06 and t07 are in both.
   **The accuracy test's own entries are left out.** Its 31 questions are themselves checked Q&As in the library
   (`build-knowledge.mjs` reads `test.jsonl` too), and each one's own answer is left out of the sources when it's asked
   (`ai-server/README.md`). Before that was taken into account, 30 of the 31 matched their own entry. Each is now
   compared with every entry except its own and that entry's phrasings.
   The pet test's header (`scripts/eval-pets.mjs`) said its questions were "never trained on" and "aren't in the v6
   training data". It only ruled out exact copies, and it now says so and cites near-copies.json (see 13).
10. **Topic words** were added after reading 50 random questions with no topic. About 22 of the 50 had a real
    topic: heat and hot pavement, wounds, exercise, age ("dog years", "is 13 old"), labour, DCM, sarcomas, swelling,
    IBD and colitis, foods (corn, rice, canned fish, biscuits, fish oil), medicines (antihistamines, CBD, Librela),
    seborrhea, glucose, CDS and hiding. Three topics are new: heat & hot weather, wounds & injuries, and exercise &
    activity. The rest of the 50 were vet-level or off-topic questions the filters missed, chat lines, a follow-up, and
    2 messages in Danish and Estonian. No-topic real questions went from 2,524 to 2,258 of 7,910 (28.5%).
    **The new words barely generalized.** The first sample suggested about 1,100 of the 2,524 had a real topic, but
    only 266 moved. A fresh sample of 50 from the remaining 2,258 (seed 2027, graded in
    `ai-server/data/a2/topic_check.csv`) found **26 with a real topic**. So about 1,170 of the 2,258 probably still have
    one (95% interval 870 to 1,470). They use words the rules don't know: spelling variants ("threw up", "hotspots"),
    brand names (Benadryl, Pepcid), foods and supplements (stevia, taurine, eggshell), breeds, and moods (sulking,
    staring). The other 24 were vet-level (11), fragments or follow-ups (7), chat, writing or off-topic (4), and vague
    (2). The topic mix in the A2 report carries this estimate. When the gap list runs, 50 unmatched no-topic questions
    are read the same way, and any common topics among them are reported.
    **No more topic words (user's decision, later the same day).** The second sample, taken after the new words, had
    more real topics (26 of 50) than the first (22 of 50). Each round fixes the sample it came from and misses the next.
    So the counts are corrected instead, and **B2 uses the corrected mix**. Another 100 of the same 2,258 were graded
    (seed 2028, not the first 50; same file), because 26 questions spread over 15 topics was too thin to split. In all,
    **76 of 150 graded have a real topic**, so about 1,144 of the 2,258 untagged real questions do. For each topic,
    corrected count = word-rule count + 2,258 × (graded questions with that topic ÷ 150). The rest (about 1,114) are
    estimated to have no real topic (vet-level, follow-ups, chat, off-topic). Code: `corrected_mix` in
    `a2_questions.py`; both mixes are in `ai-server/data/a2/report.json` (`topicMixReal`, `topicMixRealCorrected`). A
    topic seen k times in the sample adds about 15 × k questions, so small topics are rough. One topic the word rules
    don't have at all, **pain** ("how can you tell if your dog is in pain"), was seen twice: about 30 questions.

    | Topic (largest) | Word rules | Corrected | Share of questions with a topic |
    |---|---|---|---|
    | Feeding & weight | 832 | 983 | 14.5% |
    | Digestion & appetite | 575 | 650 | 9.6% |
    | Skin & coat | 448 | 568 | 8.4% |
    | Behaviour & training | 417 | 568 | 8.4% |
    | Medicine & vet visits | 249 | 354 | 5.2% |
    | Lumps & cancer | 265 | 280 | 4.1% |
    | Brain & nerves | 61 | 121 | 1.8% |
    | No topic | 2,258 | about 1,114 (estimated no real topic) | — |
11. **Cat splits credited to a dogs' page** (`q0c19b6-cat`, `q95d19a-cat`, `qa9bf28-cat`): the teammate approving
    them checks that the cat text is actually on the credited page. If it isn't, they find the right source page
    (fixing a credit isn't rewording) or leave the split unapproved. Written in `docs/animal-tags/README.md`.
12. **How the real-question count went from 7,934 to 7,910.** This was rebuilt one change at a time with
    `a2_questions.py`'s own functions (`python ai-server/a2_count_path.py` → `ai-server/data/a2/count_path.json`, which
    lists every question that changed at each step):

    | Step | Real questions | What changed |
    |---|---|---|
    | First build (team's Taglish dropped, compared without translation) | 7,934 | |
    | Team's Taglish kept | 7,934 | No real (Big Red Bark or LoTTE) question changed |
    | Compared after `withEnglish` | 7,931 | 5 "my dog is vomiting, what should I do?" questions became near-copies of the test's Taglish question "Nagsusuka ang aso ko, ano ang dapat gawin?" (cosine 0.85–0.90). 3 had been kept questions, 2 were already duplicates: −3 |
    | Near-copies of the final 100 dropped | 7,910 | 21 questions within 0.85 of the final 100: −21 |
13. **"Never trained on" claims corrected** (user's decision). Only exact copies of test questions were ever kept out
    of training. Near-copies were not, as near-copies.json shows. Every claim found by searching the repo now says
    "word for word" and points to near-copies.json:
    - `tests/ai-training-data.test.js`: both FR10.8 test titles ("No evaluation question is trained on word for word
      ... exact copies only")
    - `tests/ai-pet-context.test.js`: the FR10.8 title
    - `scripts/test-report.mjs`: the FR10.8 line of the test report
    - `scripts/eval-pets.mjs`: the header (see 9) and its console message
    - `docs/ai-evaluation-guide.md`: the opening (4 of the accuracy test's 31 questions have a near-copy in v6's
      training, 5 in v7's) and "What to report"
    - `ai-server/evaluate.py`: the opening
    - `ai-server/data/SOURCES.md`: the held-out test set checklist item
    - `ai-server/build_rag_data.py`, `ai-server/add_pet_profiles.py`: the comments on the exact-copy filter

    Left as they are because they're true: "evaluation pets are never trained on" (pets are picked by their id), and
    "held-out" where it only means a separate set. The generated test report (`docs/testing/`) still shows the old
    titles until `npm run test:report` is run again.
14. **A5 groundwork while the team works** (user's decision; it changes the step order). The parts of A5 that don't
    need tags, chat lines or rewritten passages are built on branch `v8-a5-groundwork`, locally, **not used by the app
    yet**, with no Vercel or Supabase connection (that waits for the A5 checkpoint). Code in `src/lib/companion/`,
    tests in `tests/companion.test.js` (11 tests, simulated pets in `tests/fixtures/companion-profiles.js`):
    - `sentences.js`: what a "sentence" is, defined once for the guard, the baseline and the training data (a line
      without its list marker, split at sentence ends).
    - `guard.js`: the live guard. Every sentence must be word for word a sent passage sentence, a chat line or a
      profile line, or the reply fails.
    - `profile.js`: the profile template ("Mochi is a 4-month-old female Puspin cat." "She weighs 1.8 kg."). It
      uses only what the record has. **Finding:** pet records have no spayed/neutered field, so that's said only when
      the health log has a spay or neuter surgery. The plan's example "not spayed" would be a guess about a missing
      detail (reply rule 5), so it is never said.
    - `chatLines.js`: **placeholder** chat lines, 3 per type, each starting with "[placeholder]", until the team's A4
      lines replace them. Two types are proposed beyond the plan's list: `noAnswer` (reply rule 4) and `grief` (a
      comfort line for a pet that has died, which "I'm sorry {name} isn't feeling well" doesn't fit). The team decides
      in A4.
    - `route.js`: chat handling (greeting, thanks, who, which pet, vague worry → clarifying question, grief and panic
      → comfort plus search, follow-up, health question; out of scope only when nothing is found and the message has
      no pet or health word).
    - `followUp.js`: follow-up search. The app's `queryText` already joins a follow-up to the question before it;
      this adds re-sending last turn's passages first.
    Not built yet (they need the team's work): the animal filter (tags), the baseline sentence picker and its tests
    (final passages), the vet-list next step, and wiring all of it into the chat.
15. **After reviewing the A5 groundwork** (user's decisions, the same day; branch `v8-a5-groundwork`):
    - **Spayed/neutered: never said because a record is missing.** "Not spayed" or "not neutered" is never said; the
      status is said only when the health log has a spay or neuter surgery. The plan's example in "How a reply is
      built" was changed to lines the template really makes ("Mochi is a 4-month-old female Puspin cat." "She weighs
      1.8 kg."). Replies never draw conclusions from the profile, so the status only matters as a shown detail. Adding
      a spayed/neutered field to pet records would be a separate decision, since it changes Supabase.
    - **Two more chat-line types are approved:** `noAnswer` (reply rule 4's "I don't have a checked answer") and
      `grief` (for a pet that has died). The team writes at least 3 of each in A4, with no health fact in any line.
    - **Grief only when the owner says the pet has died** (`saysDied` in `route.js`): "died", "passed away", "was put
      down", "the vet euthanized him", "namatay". "Dying", "not breathing", "collapsed", "unconscious" and "is he dead?"
      are panic: a comfort line, and the urgent lines still apply. "Should I put her down?" is a question, not grief.
      Once the owner has said the pet died, for the rest of the conversation: no chat line that asks how the pet is or
      wishes it well (each line is marked `afterLoss` in `chatLines.js`, and the team marks its own lines the same way
      in A4), no profile line and no vet-list offer.
    - **Follow-ups re-send last turn's passages only for the same pet.** Each answer records its pet (`petId`). If the
      pet selected now is different, or the answer doesn't say, nothing is re-sent. Once passages are tagged, the
      animal filter applies to re-sent passages as to search results (`allow` in `passagesToSend`). Tested with an owner
      who switches from Bantay (dog) to Mochi (cat) after a question answered from a dogs' passage.
    - **Round trip for the live guard** (`tests/companion.test.js`). Every sentence of all 407 passages (397 + 10
      splits) passes the guard on its own, as do every chat line and the sample profile lines: 3,030 sentences, no
      failures. Each passage also passes with its sentences joined by line breaks. Found and fixed on the way:
      - The splitter broke "Executive Order No. 84" and "Order No. 1, s. 2008" in two (3 passages). It no longer splits
        after "No.", "s.", "Sec." or "Art." before a number, nor after "e.g.", "i.e.", "vs.", "Dr.". "No." on its own
        (an answer) is still a sentence.
      - 21 passages are cut at the word limit when sent (`SOURCE_WORDS`, 160) and end in a partial sentence marked
        "…". The guard never allows that partial sentence, and the sentences after the cut can't be used at all. Worth
        knowing for A3: shorter passages lose nothing.
      - 544 sentences (mostly list items) have no full stop. Joined with spaces, 336 of the 407 passages would fail the
        guard, because two such sentences read as one. **Replies are joined with line breaks.**
      - 106 sentences are under 3 words ("Yes.", "No.", list items like "Distemper"). The baseline must not pick a list
        item without its heading.
    - **A6 reports every test three ways:** the full set (the go-live bar), clean of v6/v7 training, and clean and not
      near the library (`cleanIds` and `cleanAndNotNearLibraryIds` in `ai-server/results/near-copies.json`).
16. **List items, cut passages, grief per pet, dated weights** (user's decisions, the same day; branch
    `v8-a5-groundwork`, `src/lib/companion/`, tests in `tests/companion.test.js`):
    - **Reply rule 10: sentences that need context.** A list item comes with its header line (the last sentence of the
      nearest line above it that isn't a list item, also across a blank line), and a "This/These/That" sentence with the
      sentence before it, in passage order. "Grapes and raisins" without "Toxic foods:" would say the opposite of the
      passage, and the live guard alone can't see that, because every word is from the library. Built into the reply
      builder for the baseline and v8 (`reply.js`: `withContext`, `buildReply`; `sentences.js`: `passageUnits`) and into
      the live guard and the automatic checks (`missingContext` in `guard.js`). **Coverage, over the 407 whole passages
      (3,099 sentences):** 857 list items, all with a header line. 80 "This/These/That" sentences: 70 come with the
      sentence before; 10 open their passage and refer to the owner's question ("This is an emergency."), so they stand
      alone. Round trip: every sentence passes the guard with its context and fails without it, for both what the
      baseline and what the model is sent.
      *For A3:* write list items as full sentences that make sense alone. The 10 opening "This" sentences should name
      their subject: q6ea1d7, qfbd68c, q83170a, q4dd1f5, q68e395, qdf59fd, qbd12ee, qab6eae, qb22048, qcbce39.
    - **Cut passages** (`send.js`). For the model: each passage is cut at the last whole sentence within 160 words,
      never mid-sentence, and every urgent sentence after the cut is sent anyway, with its context (`modelSource`). The
      baseline scores whole passages (`fullSource`): it has no model input to keep short. First-aid guides were never
      cut (the guess that they'd be most affected doesn't apply). Urgent sentences are matched by a keyword list
      (`URGENT`: "vet now", "go now", "right away", "immediately", "emergency", "24-hour", "urgent", "can be fatal",
      "within 24 hours"...); 188 library sentences match. **Of the 21 passages the live app cuts, 1 has an urgent
      sentence after its cut:** q4e6b63, "In an emergency, go to a vet now and use the kit on the way, not instead of
      going." v6 never sees it. With the new cut it's sent: that passage fits whole once list markers aren't counted as
      words, and so do q0e1e08 and q83b3c0. The other 18 are still cut, with no urgent sentence after the cut.
      *For A3,* passages that lose sentences to the cut: qc6c64c, q1eee29, q17e7fd, q163a45, q1d0b4f, gov-56, gov-98,
      gov-99, gov-100, gov-131, gov-144, gov-145, gov-146, gov-149, gov-167, gov-175, gov-177, breed-shih-tzu.
      The live app (v6) still cuts mid-sentence (`prompt.js sourcesFor`, the format v6 was trained on). Changing that
      for v6 is a separate decision (decided in 17: v6's input stays the same, and q4e6b63's urgent sentence moves to
      the start). v8's training data must be built with `modelSource` (phase B).
    - **Grief is about one pet** (`saysPetDied` in `route.js`). Someone else's animal ("my neighbour's dog"), an
      earlier pet ("my last cat"), another of the owner's pets by name, or "my dog" in a cat's chat is not grief for
      this pet. The message is answered as usual: "My neighbour's dog died after eating chocolate. Bantay ate some too."
      is a health question and gets the poisoning first-aid guide; "My last cat died of kidney disease. How do I keep
      Mochi's kidneys healthy?" is a health question. Grief mode follows the pet (messages record `petId`): when the owner
      switches to another pet, everything works normally. A grief message that also asks something is still searched
      and answered.
    - **Weight comes with the day it was logged**, from the weight log ("She weighed 1.8 kg on 12 November.", with
      the year if it isn't this year). The profile's own weight number has no date, so it isn't said. Age is shown as
      the record has it: it's typed in (years and months), not worked out from a birthday, so it can be out of date too.
      A birthday field would be a Supabase change and hasn't been decided.
    - **Line breaks in the chat:** the app's reply view already shows single line breaks as new lines and "- " lines as
      a list (`Reply` in `src/pages/Assistant.jsx`). The reply builder keeps each list item's marker. Check again when
      connecting to the live chat in A5.
17. **The cut urgent line, ages, other deaths, team tasks** (user's decisions, the same day):
    - **q4e6b63: the passage changes, not v6's input.** v6 was trained on today's format (the first 160 words, cut
      mid-sentence), so what it's sent stays the same. Instead, the passage's last sentence, "In an emergency, go to a
      vet now and use the kit on the way, not instead of going.", moves to the start, with no word changed. It is
      prepared in `ai-server/data/passages/passage_changes.csv`, status **needs check**, on branch `ai-evidence-check`
      (pushed, so the team can check it; task 2 in `docs/team-tasks.md`). `tests/passage-changes.test.js` checks that
      only that sentence moved and that the library keeps the old text until a teammate has checked it. With the
      change, v6's 160 words include the urgent line; today they don't.
      **Measured** locally, with the cached search model and no connection, through the app's own search and evidence
      check, with both versions of the passage embedded the same way: 112 labelled questions (also as a dog owner and as
      a cat owner), the 100 new real questions, and the 10,206 questions kept in A2. **No question's sent passages or
      shown answer changed.** Whether v6 then puts the line in its answers isn't measured yet; A6 will show it.
      **Next:** a teammate checks it → Claude tells the user → **the user's OK to deploy.** Applying it changes the
      passage in `ai-server/data/open/researched_qa.csv`, `ai-server/data/train.jsonl` and `public/knowledge/index.json`,
      and recomputes only this entry's search vector. Re-embedding today's text gives cosine 0.9968 with the stored
      vector, so a full `npm run knowledge` would shift all 610 vectors slightly; that would be a separate change to
      measure. The companion test that expects the line to be missing from v6's input changes at the same time.
      **v6's A6 numbers use the updated library.** The v6 numbers in the go-live bar were measured with the old order.
      If the change isn't live by A6, the A6 report says so.
    - **Ages stay as the owner typed them.** Recorded under "Known limits and later improvements", with two later
      improvements that are not for now: a birthday field and a "passed away" mark on pet records. Both change Supabase
      and need the user's OK.
    - **A death message always gets a kind reply** (`route.js`, tests in `tests/companion.test.js`). **Measured first:**
      today's search sends no passage and shows no answer for "My neighbour's dog died.", "Bantay passed away.", "My
      dog died this morning" or "My friend's cat passed away last week.". The library has no passage on a pet's death
      (3 passages mention "put to sleep", about rabies and the law). So without this, "Bantay passed away." in Mochi's
      chat would have got the out-of-scope line (it has no pet or health word), and "My neighbour's dog died." the
      "no checked answer" line.
      - Another animal died (someone else's, an earlier pet, "my dog" in a cat's chat) and nothing more is asked: a
        `griefOther` line, a new chat-line type with no `{name}` ("My neighbour's dog died.", "My last cat died of
        kidney disease.", "Namatay yung aso ng kapitbahay namin.").
      - It asks something, or says something about the owner's own pet's health: answered as usual ("...Bantay ate
        some too." gets the chocolate urgent lines; "...now my dog is not breathing!" is panic).
      - Another of the owner's pets by name ("Bantay passed away." while Mochi is selected): grief with that pet's name
        ("I'm so sorry about Bantay."). Grief mode applies in Bantay's chat; Mochi's chat goes on as usual. With no pet
        selected, the owner isn't asked "which pet?" first.
      - A grief message that asks nothing more gets only the urgent lines of what's found, and no "no checked answer"
        line when nothing is found (`urgentOnly`).
      - Tagalog puts who died after the verb ("namatay yung aso ng kapitbahay namin"), so the rest of the sentence is
        read too, and Tagalog words for someone else's animal (kapitbahay, kaibigan, kapatid...) were added.
      Limit of word rules: "My neighbour's dog died. She was sick for weeks." is answered as a health question, because
      "she" could be the owner's pet, and "She ate some too" must get the urgent lines (rule 3 beats a kind line).
    - **Team tasks:** `docs/team-tasks.md` lists the five tasks, the file for each, how to do it and what it unblocks.
      There's also an empty `docs/chat-lines/chat-lines.csv` for A4 (10 types, `griefOther` included). Both are on
      `ai-evidence-check`, pushed; `v8-a5-groundwork` is not pushed.
18. **Urgent lines after a death, death phrases, other pets, the urgent-sentence sheet** (user's decisions, the same
    day). They came after 7 grief messages were run through the groundwork with Bantay selected. "Bantay died after
    eating rat poison." and "...hit by a car and died." got "go to a vet now" lines, one saying "even though he seems
    fine". "We had to put Bantay down today." wasn't recognised and got the out-of-scope line. "Bantay died. Should I
    worry about Mochi?" was searched as Bantay's chat.
    - **Urgent lines are left out after the death of the pet the chat is about** (the selected pet; in the chat about
      pets in general, the owner's pet that died), when it's said with no panic word and no doubt. Rule 3 now has this
      exception. If urgent lines were found and left out, and the owner has other pets, one `otherPets` chat line
      invites questions about them. It's a new type: `{others}` is their names, and the lines are placeholders until
      A4 (`urgentPart` in `send.js`). Only when lines were really left out: "Bantay passed away last night." gets the
      grief line alone. A panic word or doubt is panic: the comfort line, urgent lines kept, and no grief mode. That
      covers "I think he died", "might have died", "he's not breathing", "Bantay is dead?", "Did Bantay just die?",
      "patay na yata". "At the emergency vet" isn't a panic word.
      **Open:** when another pet is selected, urgent lines are kept, because the decision names the selected pet.
      "Bantay died after eating rat poison." in Mochi's chat gets the poisoning guide's "go to a vet now" lines, under
      Mochi's profile line.
    - **Death phrases:** "put/had <pet> down", "put ... to sleep", "had ... put down", "... was euthanized" and "we
      euthanized <pet>", where the pet is one of the owner's pets by name, "him/her", or "my/our dog/cat...". Also "he's
      dead", the short form of "is dead", which was already matched. Not "lost", which can mean missing. Not "put Mochi
      down on the sofa", "put Mochi down and she limped", "put Bantay to sleep in his crate every night" or "how do I put
      my puppy to sleep?". In Mochi's chat, "We had to put Bantay down today." is Bantay's death.
    - **Which pet the answer is for** (`about` in `route.js`): the pet named in the sentence that asks the question (a
      "?" or a question word; with neither, the whole message), leaving out a pet whose death the message states. That
      pet's animal filter, profile line and vet list are used. Two pets named → "Which pet is this about?". With no pet
      selected, a message naming one pet is answered for it without asking. The search text stays the whole message:
      the question sentence alone would lose "rat poison" in "Bantay died after eating rat poison. Should I worry about
      Mochi?".
    - **Urgent-sentence sheet:** `docs/urgent-lines/urgent-lines.csv`, on `ai-evidence-check`, pushed (team task 6).
      The keyword list marks **160 sentences**, appearing 188 times in 121 of the 407 passages. `npx vite-node
      scripts/urgent-lines.mjs` keeps the team's marks and copies the confirmed ones (yes or no, with a name) into
      `src/lib/companion/urgentMarks.json`. `isUrgent` uses a confirmed mark instead of the keywords, both ways; a
      sentence without one keeps the keywords. 0 confirmed so far. A test keeps the JSON equal to the sheet's confirmed
      rows.
    - **The 7 messages again** (Bantay selected, Mochi the other pet, placeholder lines). Messages 1, 2, 5 and 6 get the
      grief line alone; 5 is now recognised. Messages 3 and 4 get the grief line and "If you'd like to ask anything
      about Mochi, I'm here.", with 4 and 2 urgent lines left out. Message 7 gets the grief line, Mochi's profile lines
      and "I don't have a checked answer for that yet.", because nothing was found with the cat filter.
19. **The v8-draft sprint** (user's decision, the night of 2026-11-27 to 28, until about 03:00). **Nothing goes live:**
    v6 stays on the website. The trained model is called **v8-draft** and is saved only to the user's Google Drive.
    This changes the step order: it trains before A3 (rewritten passages), A4 (the team's chat lines) and the team's
    tags, so every number from it is a draft.
    - **Rat poison in Mochi's chat** (user's decision, settles the open point in 18): "Bantay died after eating rat
      poison." in Mochi's chat also leaves out the urgent lines, and Mochi's profile lines too, and uses the same
      otherPets line.
    - **Draft animal tags** (`docs/animal-tags/draft-tags.csv`, on `ai-evidence-check`, pushed): a draft tag for all
      407 passages, made by a script from each passage's own words, with a one-line reason and `unsure`. 162 `all`,
      131 `dog`, 85 `cat`, 29 `other`; 107 marked unsure. First-aid guides are drafted `all`. These are not team tags:
      the sprint uses a teammate's confirmed `team_tag` where there is one, and the draft tag otherwise.
    - **This computer** (Ryzen 5 5600G, integrated graphics) has no usable GPU and no Apple chip. So the teacher and
      the training run on Colab's free T4 GPU, and everything else runs here (v8-draft's test run on the CPU takes
      about 1.75 s per prompt).
    - **Training prompts** (`scripts/v8draft-prompts.mjs` → `ai-server/data/v8draft/`): questions from the A2 pool,
      never a test question (the new 100 are left out, as are the questions already dropped as close to a test
      question), in a fixed random order. 6,795 were searched to get **1,350 with a passage and 150 with none** (10%).
      Each gets a simulated pet: 8 profiles, 4 dogs and 4 cats, none named like a pet-test pet, matching the animal
      the question names. The app's own search and evidence check, with the animal filter (the 5 mixed passages and
      `other` passages left out). The passages' sentences are numbered in groups that keep reply rule 10's context
      together; only sentences within the first 160 words are numbered (as `modelSource`). Urgent sentences are never
      numbered: code adds them. Questions with no passage get the closest passages anyway, and the expected answer is
      "0". Prompts are 290 words in the median, 562 at most. 1,094 of the 1,500 are for dogs: the pool's questions
      are mostly about dogs.
    - **The teacher:** Qwen2.5-7B-Instruct in 4-bit (vLLM with the official AWQ version if it installs on Colab,
      otherwise transformers with bitsandbytes), greedy, numbers only. Its exact version is saved by the notebook in
      `teacher_version.json`. The notebook is `ai-server/colab/v8_draft.ipynb`, with a first-time guide in its top cell.
      Public models only, no token, no password.
    - **v8-draft:** trained from Qwen2.5-0.5B-Instruct, the model v6 started from (not v6's weights), with v6's
      settings: LoRA r 16, alpha 32, dropout 0.05, attention layers, learning rate 2e-4 (cosine), 1 epoch, batch
      4 × 4, full precision, max length 1,024. Prompt → group numbers; loss on the numbers only.
    - **Replies, for the baseline and v8-draft alike** (`scripts/v8draft-replies.mjs`): the picked groups plus every
      urgent sentence of those passages, each with its rule 10 context, in passage order, through the live guard.
      "0" or nothing picked: no answer is shown, and no urgent line is added either, since the passages found don't
      answer the question. **Provisional** (user's note): "urgent lines only when a group is picked" changes rule 3
      (urgent lines always stay), and the user decides after grading. The results count, for each version, the "0"
      replies that left out urgent lines, and the review sheet shows those lines. **Reverted after grading** (user's
      decision, below): urgent lines stay on "0" replies too.
    - **The baseline** picks groups with the app's sentence model (MiniLM): it keeps the best-scoring group if it
      scores at least a minimum, plus up to 2 more close to it.
    - **Evaluation** (`scripts/v8draft-eval.mjs`): v6's saved answers, the baseline and v8-draft on the benchmark (99
      scored) and the pet test (68), with the automatic checks as counts, on the full sets and both clean subsets.
      v6's numbers come from the files behind the go-live bar, and the script reproduces them (48 of 58 copy test, 56
      of 66 shown on answerable questions, 4 wrong credits; pet test 66 of 68 passed).
    - **Skipped tonight** (still in the plan, not done): conversations (multi-turn), the model choosing chat lines,
      the 30 hand-written profiles test, the Taglish test, the blind 40, the practice questions written by the 7B
      model (B2), and the B5 check by two teammates.
    - **The baseline's limits are tuned once, on the training prompts only, then locked** (user's decision). This was
      fixed before any teacher label existed. Grid: min 0.30–0.65 in steps of 0.05, × near 0, 0.03, 0.05, 0.08, 0.12,
      × max 1, 2, 3 (120 settings). Examples: the labeled training prompts kept for training. Score: the mean F1
      between the baseline's groups and the teacher's (1 when both pick nothing). Ties: the higher min, then the lower
      max, then the lower near. **Left out of the tuning: prompts with a passage where the teacher said "0"**
      (user's decision). The teacher's first 20 training replies suggest it's too strict there; its "0" on no-passage
      prompts is kept, and the training labels are not changed. This was decided from training examples, before any
      tuning and before the baseline's locked test run. (The one untuned test run, above, has no teacher labels, so
      it couldn't inform this.) `tune` writes `ai-server/results/v8draft/baseline-limits.json` and refuses to run
      again; the baseline's test run refuses to start without it, and the tests are run once with the locked limits.
      Before tuning, one test run had used untuned limits (min 0.45, near 0.08, max 3, set before any result). It's
      kept as `answers-baseline-untuned.jsonl` and isn't the baseline's result.
    - **Found in the untuned run, and fixed before the locked run. A prompt-building bug fix, not a tuned setting**
      (user's note): the animal-filter rule (only passages for the pet's animal, or for all pets) was decided before
      any test, and the training prompts already applied it. The bug: with no pet selected (the benchmark and the new
      100), the test prompts applied no animal filter, even when the question names the animal. Now the animal
      the question names sets the filter, Tagalog included; the search itself still runs as the app runs it. This
      changed 2 of the 280 test prompts: r18 ("My senior dog is drinking a lot more water than usual") lost its only
      passage, qf8b878 (tagged `cat`), and t07 ("Nalalagas ang balahibo ng pusa ko") lost the dogs' hair-loss passage.
      The 1,500 training prompts always had a pet and are unchanged. The evaluation's wrong-animal check now reads
      Tagalog too ("pusa ko" is a cat); before, it missed t07.
    - **The two wrong-animal cases' tags are right under the sheet's rules,** so they weren't moved up the team's list.
      qf8b878 ("How much water should my pet drink...") is from Cornell's Feline Health Center and has two facts only
      for cats, so it's `cat` (marked unsure). q17e7fd is the Merck dogs' hair-loss page, so it's `dog`.
      **qf8b878 stays `cat`** (user's decision): `all` would send cat-only facts to dog owners. So the library has
      nothing for a dog that drinks more than usual: **"dog drinking more water than usual" is on the A3 gap list**
      (`docs/ai-knowledge-gaps.md`, "For A3: gaps the animal filter opens"), with r18 as the example. The A2 gap list
      carries it too when it runs.
    - **The untuned baseline's 17 wrong credits on the benchmark:** **0** where the credit names a passage the sentence
      didn't come from (credits are built from where each sentence came from; checked for every sentence); **17**
      where the sentence comes from a passage other than the expected one, credited correctly. Of the 17, 14 came from
      groups the baseline picked and 3 from urgent lines code added. In 13 the expected passage was also used (a
      second passage on top); in 4 it wasn't, and in 2 of those (r08, t06) the expected passage is one of the 5 mixed
      passages left out tonight. Pet test: 0 and 25.
    - **The teacher's first 20 replies** (cell 4, read by the user). In 7 of the 16 with a passage it said "0". Two of
      those are right: a2-11361 (a dog question paired with a cat, below) and a2-01113 (a vet-level drug question).
      Three look too strict. In a2-00057 "is my cat fat", groups [2] (the home check), [3] (signs of overweight) and
      [4] (ideal score) answer it. In a2-03883 "what can be done for arthritis of the spine in dogs", [3] "What helps",
      [4] and [5] answer it for arthritis in general, not the spine. In a2-00129 "Kinakamot ng pusa ko ang tenga niya"
      (my cat keeps scratching her ear), the passage is about itchy skin and names mites but not ears: a partial
      answer. The library's ear-mites passage wasn't sent, possibly because "tenga" isn't translated for search. The
      teacher isn't changed tonight (user's decision); its full "0" rate goes in the report.
    - **Questions that name a breed of the other animal** (user's decision, after a2-11361: "I have a golden
      retriever..." paired with a cat): the pet is matched only from animal words, so breeds were missed. The 01:30
      check drops any example whose question names an animal or a breed (the app's breed guide with its other names,
      Aspin and Puspin included, plus common breed words such as retriever, doodle, terrier) that isn't the pet's.
      It catches 24 of the 1,500 training prompts, all dog breeds paired with a cat.
    - **"0" replies and urgent lines:** when a version says "0", code adds no urgent line, even if the passages sent
      have some (Decisions 19, "Replies"). Cell 4's printout said "urgent added by code" for any prompt whose passages
      have urgent lines, which read as if they were added to a "0" reply; the label now says "code adds them only if a
      group is picked". For grading, the review sheet marks every "0" reply whose passages had urgent lines, with the
      lines that were left out, so they can be judged (columns `baseline_0_with_urgent`, `v8_draft_0_with_urgent`).
    - **The teacher, as it ran** (`ai-server/data/v8draft/teacher_version.json`): Qwen/Qwen2.5-7B-Instruct, revision
      `a09a35458c702b33eeacc393d103063234e8bc28`, on transformers 5.22.1 + bitsandbytes 0.50.2 (4-bit nf4), torch
      2.14.0, on a Tesla T4. vLLM wasn't used: the notebook fell back to transformers. Greedy, at most 12 new tokens.
      It labeled all 1,500 prompts, with 1 unusable reply. It said "0" on **486 of the 1,349** usable prompts with a
      passage (36%) and on **132 of the 150** no-passage prompts (88%). When it picked groups, it picked 2 in the median
      (6 at most).
    - **The 01:30 check** (`scripts/v8draft-filter.mjs`): **1,457 kept, 43 dropped**. 24: the question names a dog
      breed and the pet is a cat (in `drop_ids.txt`, uploaded to Drive for cell 6). 18: no-passage question, but the
      teacher picked a group. 1: unusable reply (cell 6 drops these two kinds itself). No example failed the animal
      tags, used a mixed passage, or built a reply that fails the live guard. Kept: 1,330 with a passage (472 of them
      labeled "0") and 127 with none. **Tags: none confirmed by a teammate by 01:30**, so all 260 passages used in the
      kept examples carry draft tags.
    - **The baseline's limits, tuned once and locked** (`ai-server/results/v8draft/baseline-limits.json`): **min 0.45,
      near 0.12, max 3**. Mean F1 0.489 against the teacher on 985 training prompts (the kept prompts, leaving out the
      472 with a passage labeled "0"). The baseline's test run then ran once with these limits.
    - **Dry run of v8-draft's test pipeline** (while cell 6 trained): the base Qwen2.5-0.5B-Instruct with no adapter
      (`V8DRAFT_ADAPTER=none`), from this computer's cache, on 5 test prompts. It answered with numbers (about 1.8 s a
      prompt), and the replies built from them passed the live guard. The dry run's outputs were deleted.
    - **The review sheet is blind** (user's decision; `ai-server/results/v8draft/review-sheet.csv`, key in
      `review-key.csv`). For each of the 30 questions the three answers are shuffled, in a fixed order per question,
      and labeled A, B, C. Each answer is what the owner would see. "No checked answer" reads the same for every
      version, and v6's notes about the app's check are removed. A grading guide is in the first rows (set = GUIDE):
      correct / partly / wrong / fair no-answer / unfair no-answer, wrong-animal facts, misleading content, and whether a
      left-out urgent line should have been shown. The 15 pet-test rows are drawn, in the same fixed order, from the 66
      prompts where v6's shown answer is known; for the other 2, the app showed its search answer, which wasn't saved.
      Limit: graders may still tell v6 apart by its style (it writes its own sentences; the other two quote the
      library).
    - **v8-draft's training run** (cell 6, Colab T4): 1,457 examples, all 92 steps in about 10 minutes. Loss went
      from 1.00 at step 10 to 0.34 at step 90. Batch 1 × 16 (effective 16, the same as v6's 4 × 4); otherwise v6's
      settings, as above (`v8_draft_info.json` in the adapter; transformers 4.57.0, peft 0.17.1, trl 0.23.1, torch
      2.14.0). The adapter (12 MB) is in Google Drive and in `ai-server/adapters/v8-draft/` on this computer, not in
      git. v8-draft's test run used this computer's CPU, greedy, at most 12 new tokens, with the prompts exactly as
      in training.
    - **The review sheet was reshuffled** when v8-draft's answers went in, with a new seed (`blind-2`), and
      `review-key.csv` was rewritten (user's note). The first version showed "(not run yet)" in v8-draft's column on
      every row, which gave its letter away to anyone who saw it.
    - **Notes from reading the sheet** (user's notes; no code changed and the locked baseline not rerun tonight):
      - *A5:* the reply builder can show an urgent list header without its items: "Go to the vet now if he:" with
        nothing under it (row bd80159c-a1). The header is urgent by its words, but rule 10 only brings a list item's
        header, not a header's items. Fix in A5.
      - *A3:* library sentences have a fixed he or she, so an answer built from them can use the wrong pronoun for
        the pet. A rewrite item for A3.
      - *Limit:* the app's evidence check let through answers with words that are in no passage ("Goose now:",
        "Goosebumps:"), so "not backed by a passage" undercounts. It's reported as a limit of that count. The
        baseline's and v8-draft's replies also pass the live guard, which allows only whole library sentences.
    - **Results** (`ai-server/results/v8draft/eval.json`; every subset is there too). Full sets, as counts:

      | Benchmark (99 scored) | v6 | Baseline | v8-draft |
      |---|---|---|---|
      | Answers shown | 58 | 53 | 34 |
      | Shown on questions it can answer (66) | 56 | 50 | 34 |
      | Shown on questions it can't answer (33) | 2 | 1 | 0 |
      | Copy test: 90%+ of a passage | 48 of 58 | 5 of 53 | 8 of 34 |
      | Not backed by a passage (undercounts, see the limit above) | 0 | 0 | 0 |
      | Wrong credits | 4 | 16 | 6 |
      | Wrong animal | 1 | 0 | 0 |
      | "0" replies that left out urgent lines | n/a | 3 | 11 |

      | Pet test (68) | v6 | Baseline | v8-draft |
      |---|---|---|---|
      | Answers shown | 66 | 67 | 46 |
      | Passed | 66 | 66 | 45 |
      | Copy test | 54 of 66 | 1 of 67 | 8 of 46 |
      | Wrong credits | 9 | 30 | 6 |
      | Wrong animal | 2 | 0 | 0 |
      | "0" replies that left out urgent lines | n/a | 0 | 13 |

      Clean subsets: the same pattern (benchmark clean 76: shown on answerable 34 / 33 / 20 of 43; clean and not near
      the library 69: 29 / 26 / 15 of 36; pet test clean 49: passed 47 / 47 / 33; clean and not near the library 40:
      38 / 38 / 25). No unusable v8-draft replies; every baseline and v8-draft reply passes the live guard. v8-draft
      says "0" far more often than the others, as the teacher did (36% on prompts with a passage). Against the go-live
      bar (set before the results): the copy test (under 40%), not backed (0) and wrong animal (0, under draft tags) are
      met by both; the pet test (66 or more) only by the baseline; answers shown on answerable questions (84.8% or more)
      and wrong credits (4 or fewer) by neither. These are draft numbers: draft tags, the teacher not graded, and the
      30-question review not yet done. Nothing goes live; the user decides what's next.
    - **Tally of the graded review** (`scripts/v8draft-tally.mjs`, ready before any graded sheet came back): reads one
      or two graded copies of the review sheet, unblinds them with `review-key.csv`, and counts per version, overall
      and per set: correct, partly, wrong, fair no-answer, unfair no-answer, ungraded, wrong animal, misleading, best
      (several letters count for each; ties counted apart), and urgent_should_show (yes / no / not marked, for answers
      whose urgent lines were left out). With two graders it lists every disagreement, per answer and field, and the
      agreement counts. Tested on made-up graded copies, which were then deleted.
    - **The first graded review** (`ai-server/results/v8draft/review-sheet-graded-1.csv`, tally in `tally.json`).
      **One grader, AI-assisted** (`checked_by` = "grader 1 (AI-assisted)"; no name was given). This is not the
      two-teammate check, and not a vet's. Marks merged by id into the blind-2 sheet: all 30 matched.

      | 30 answers each | v6 | Baseline | v8-draft |
      |---|---|---|---|
      | Correct | 14 | 14 | 9 |
      | Partly | 12 | 11 | 7 |
      | Wrong | 3 | 5 | 1 |
      | Fair no-answer | 1 | 0 | 4 |
      | Unfair no-answer | 0 | 0 | 9 |
      | Wrong animal | 3 | 0 | 0 |
      | Misleading | 7 | 6 | 6 |
      | Best (several letters each count; no ties) | 16 | 12 | 7 |
      | Left-out urgent lines judged "should show" | — | — | 7 of 7 |

      Pet test (15): correct 10 / 10 / 7, unfair no-answer 0 / 0 / 3. New 100 (15): correct 4 / 4 / 2, unfair no-answer
      0 / 0 / 6. v8-draft's 9 unfair no-answers fit the teacher's strictness. **All 7 urgent lines that v8-draft's "0"
      replies left out were judged "should show"**: evidence on the provisional "urgent lines only when a group is
      picked", which the user decides. Unblinded from the grader's notes: the list items that lost their "Don't"
      header (3bc40c8d-e3, cbe0eea7-d2), the made-up headings ("Goose now:", "Goosebumps:", "Goose:") and an answer cut
      off mid-word are all v6's own text. The urgent list header with nothing under it (the A5 note) is in 1 baseline
      answer and 4 v8-draft answers.
    - **The provisional rule is reverted** (user's decision, after the graded review): urgent lines from the passages
      sent stay even on "0" replies, as rule 3 says. The AI-assisted grading judged all 7 urgent lines that v8-draft's
      "0" replies had left out "should show". The code is changed (`scripts/v8draft-replies.mjs`: a "0" reply shows "I
      don't have a checked answer" plus the urgent lines, and their passages are credited; the evaluation and review
      sheet follow). No test was rerun tonight, so every number above was measured with the provisional rule.
      **To check in A6:** urgent lines on unrelated questions. With the revert, a "0" reply can show urgent lines from
      passages that don't answer the question. Example, a training prompt with no passage: a2-10126 "my dog seems to
      drink more water than he should" got the diarrhea passage (q394ce7) and the vomiting passage (q881818), whose
      urgent lines are about diarrhea and vomiting.

20. **Tags, the teacher's prompt, credits and the urgent header** (user's decisions, the night of 2026-11-28, until
    about 03:30). No locked test was rerun.
    - **Tag decisions** (`docs/animal-tags/animal-tags.csv`, on `ai-evidence-check`), recorded with `checked_by` =
      "T1 (AI-assisted)" (T1 is the user; the group keeps the list of who each code is). Only the 80 look_first=yes rows were touched; the 327
      look_first=no rows weren't. **71 rows now have a team_tag** (29 all, 25 other, 9 dog, 8 cat):
      - Splits approved: q95d19a-dog, qca693b-dog, qca693b-cat, qa9bf28-dog, qf65362-dog, qf65362-cat (dog / cat as named).
        q0c19b6-dog waits for its credit check. Held, credit to fix: q0c19b6-cat, q95d19a-cat, qa9bf28-cat. A3 note
        on both qf65362 splits: "Older dogs and cats..." and "For both..." read oddly in a one-animal passage.
      - qca693b and qf65362 have both splits approved, so the splits replace them (a team_note says so; the originals'
        tags are left blank). The other 3 mixed originals are unchanged.
      - The other 65 look_first=yes rows take `suggested_tag`, except: qbd12ee `cat`; qb22048 `dog`; `all` for
        qdb2bc6, q75621c, qec8780, q4b1991, qb3053f, qd2d323, q28d471, gov-10, gov-11, gov-12, gov-68,
        guide-accident, guide-urinary and guide-vomiting.
      - team_note "index list, not an answer; clean up in A3" on gov-2, gov-7, gov-10, gov-11, gov-12, gov-69.
      - `node scripts/animal-tags.mjs`: checkedByTeam 65 (it counts the 397 passages, not the splits), splitsApproved 6.
    - **A less strict teacher prompt** (`ai-server/colab/teacher_prompt_v2.json`; user's decision): "0" now means no
      group helps with **any part** of the question; for a partial answer, the teacher picks the groups that help. It
      still says "0" when the groups are about a different problem, or when they or the question are about a different
      animal than the pet. The last line of the user turn changes to match ("Which numbers help answer the question,
      or any part of it? ... If none helps with any part of it, reply 0."); the passages and groups are unchanged.
      **Not used for any label yet.** It's tried first in the notebook's new **cell 4b** (after cell 4), on 40
      training prompts, with the first teacher's replies beside the new ones:
      - cell 4's 20 (16 with a passage, among them a2-00057, a2-00129 and a2-03883; the 4 near-miss cases);
      - 20 more, drawn with a fixed seed (`teacher-v2-40`): 9 with a passage that the first teacher labeled "0", 5
        where it picked groups, 3 more no-passage prompts, and 3 questions naming a dog breed asked for a cat (from
        `drop_ids.txt`), where "0" stays right. With a2-11361 that makes 4 breed cases.
      - Cell 4b works on a fresh runtime by itself: no vLLM; the same teacher (Qwen2.5-7B-Instruct, revision
        a09a354...) with transformers in 4-bit nf4, greedy. At most **24** new tokens, not 12: the first run's
        a2-10081 reply ('5,10,11,12,1') looks cut off. The old replies are written into the cell from `labels.jsonl`;
        it prints both and counts the "0"s per kind, and saves `teacher_v2_40.txt` in Drive.
      - Checked here before pushing: every cell parses; the new last line matches all 1,500 prompts; the cell's code
        ran end to end on this CPU with the small Qwen2.5-0.5B in place of the teacher (its picks are meaningless and
        were deleted). The teacher itself hasn't run this prompt yet.
    - **Credit check** (`docs/animal-tags/credit-check.md`, on `ai-evidence-check`; **no credit changed** until the
      user approves). The candidate pages are the original passages' sources in `researched_basics.csv` (the library
      kept only the first as the credit), read on 2026-11-28 with an AI fetch tool:
      - q0c19b6-cat: its cat lines are on Cornell's "How often should you feed your cat?". Proposed credit: Cornell.
      - q0c19b6-dog: Merck backs only "Adult dogs: most do well on 1 or 2 meals a day". The 8-to-12-hours line and
        most "How much" lines are on ASPCA Dog Nutrition Tips. The label line ("based on an average pet") was found
        on none of the pages read.
      - q95d19a-cat: draws on two pages, ASPCA Cat Grooming Tips (most lines) and Humane World ("every 2 to 3 weeks",
        "cornstarch"), which disagree on how often (ASPCA: every 10 days to 2 weeks). "One or two claws" is on
        neither (ASPCA: no more than two). No single page backs all of it.
      - qa9bf28-cat: every cat line is on ASPCA Cat Grooming Tips. Proposed credit: that page.
    - **q4e6b63 shown before and after** for the user's check (`passage_changes.csv`, still "needs check"): the
      urgent sentence is the last of "before" and the first of "after"; with it taken out, the two texts are
      identical, character for character (790 characters and 148 words each). `tests/passage-changes.test.js` passes.
    - **The dangling urgent header is fixed** (the A5 note in 19; user's decision): a list header ending in ":" is
      never shown without at least one of its items. `passageUnits` lists each such header's `items`; the reply
      builder (`withContext`) brings all of them when none was picked (rather than leaving the header out, so an
      urgent header keeps its signs, rule 3), and the live guard fails a reply that shows such a header with none of
      its items after it (`danglingHeaders`). The library has 150 ":" headers; cutting a passage for the model never
      strands one. One ":" line ends its passage with nothing after it (gov-52, "...here are suggestions to keep your
      pet safe:"): the builder leaves it out and the guard fails it alone. **For A3:** gov-52 is missing its list.
      Tests in `tests/companion.test.js` (q0e1e08 "Go to the vet now if he:", the row bd80159c-a1 case; gov-52; the
      round trip over every passage). All 289 unit tests pass. **Not rerun:** the baseline and v8-draft tests. Their
      saved answers still have the bug (1 baseline and 4 v8-draft answers in the graded sheet); the scripts would
      give the fixed replies on their next run.
    - **Chat lines drafted** (`docs/chat-lines/chat-lines.csv`, on `ai-evidence-check`; user's decision): 4 per type,
      44 in all, `written_by` "Claude draft", `checked_by` empty. Not approved: the app keeps its placeholders until a
      teammate checks them (A4). `after_loss` marked: 35 yes, 9 no (lines that ask how the pet is or wish it well,
      all 4 `clarify` lines, and lines like "I help you look after {name}"). No {name} in whichPet, griefOther and
      otherPets; {others} only in otherPets. Checked: no line matches the app's health-word test (`SYMPTOM`), with
      {name} filled in as a name and as "your pet". Two comfort lines ("Here's what I found") carry a note: only when
      an answer or urgent lines follow.
    - **Unsure draft tags outside the look_first list** (`docs/animal-tags/unsure-rest.csv`, on `ai-evidence-check`;
      a copy on the user's Desktop): of the 107 draft tags marked unsure, 68 are look_first=yes rows (tagged above or
      held) and **39** aren't (draft `all` 24, `cat` 9, `dog` 6; 21 of them name no animal). None has a team_tag.
    - **After the user read the results** (the same night):
      - **q4e6b63 approved** (`passage_changes.csv`: team_ok yes, checked_by "T1 (AI-assisted)", 2026-11-28, on
        both branches). The library and the live site keep the old text until the user's OK to deploy.
      - checked_by is "T1 (AI-assisted)" everywhere (user's correction): checked_by names the person who checked, by the group's code, never Claude. It replaced the earlier placeholders ("reviewer 1", then "Claude").
      - **qa9bf28-cat:** the proposed credit is ASPCA Cat Grooming Tips
        (https://www.aspca.org/pet-care/cat-care/cat-grooming-tips). Once the user confirms the link, the credit is
        switched and the split approved. Not done yet.
      - **Held, with notes:** q0c19b6-dog and q0c19b6-cat (the "amount on the label" line has no source), and
        q95d19a-cat (its trim frequency conflicts with ASPCA, and "one or two claws" has no source). **The same lines
        are in the live originals q0c19b6 and q95d19a**, so they're noted there too.
      - **For A3: check each passage line by line against its credit.** The credit check found lines with no source
        and lines that conflict with a source in the live library (above), and most passages keep only the first of
        several research sources as the credit. A line no source backs is fixed in A3, under the usual rules: a
        teammate checks it, and nothing unchecked enters the library.
      - **`ai-server/colab/teacher_check_4b.ipynb`**: cell 4b alone, with a one-line note on top (user's request:
        cell 4 kept being run by mistake). The generator writes it from the same cell, so the code is identical.
    - **The teacher check (cell 4b) results** (user's report; the full output is `teacher_v2_40.txt` in Drive, not
      in the repo): **prompt v2 did not reduce the over-caution.** On the 29 cases with a passage, "0" went from 15 to
      16. It fixed a2-00057 ("is my cat fat"), broke a2-00124 (a question that exactly matches a library question),
      and got every near-miss case right. **Decision: keep the first prompt and its labels; no relabeling.**
      `teacher_prompt_v2.json` stays as a record of what was tried.
    - **The teacher's fixed development set** (`ai-server/data/v8draft/teacher_dev40.jsonl`; user's decision): these
      40 cases, for every future prompt try, so each one is measured on the same cases. Each line has the id, which
      half it came from, its kind (29 with a passage, 7 no-passage, 4 dog breeds asked for a cat), the pet's animal,
      the number of groups, the question and the first teacher's reply. **No test question is in it:** all 40 are
      training prompts from the A2 pool, which already left out the test questions and those close to them; checked
      again: no id is a test id, and no question matches any of the 228 test prompts' questions.
    - **Next steps added** (user's decision): (1) few-shot examples that include a partial answer, and (2) a prompt
      that asks yes or no for each group, both measured on the 40-case set against the first teacher's replies.
      (3) A **search fix**: the Tagalog "tenga" (ear) isn't translated for search, so a2-00129 ("Kinakamot ng pusa
      ko ang tenga niya") never gets the ear-mites passage.
      **The output itself** (pasted by the user afterwards; `ai-server/results/v8draft/teacher_v2_40.txt`, and each
      case's new reply is in `teacher_dev40.jsonl` as `prompt_v2_reply`) confirms the counts: on cases with a passage,
      "0" 15 → 16 of 29; no-passage 6 → 7 of 7 "0"; breed cases 4 → 4. Changes: "0" → groups only on a2-00057;
      groups → "0" on a2-00124 and **a2-06662** ("chewing behaviour 8 month puppy", [1] before), and on the no-passage
      a2-10209 ("What is your name?"), which the first teacher had wrongly given [1]. Picked different groups on 5
      (a2-10081, a2-12853, a2-13436, a2-03545, a2-06513). a2-10081 confirms the first run's 12-token cut: '5,10,11,12,1'
      then, '5,10,11,12,15' with 24 tokens. No unusable replies.
    - **Known issue in v8-draft's training labels: the teacher's 12-token limit** (counted after the a2-10081 case;
      nothing changed or retrained; `ai-server/results/v8draft/labels-12-token-cut.json` lists the ids). The Qwen2.5
      tokenizer writes each digit and comma as its own token. Of the 1,500 labels in `labels.jsonl`, **54 used all 12
      tokens**, so they may have been cut off (a reply that ends exactly at 12 can't be told apart from a cut one).
      All 54 are prompts with a passage, and **all 54 were kept for training**. Of them:
      - **8 end in a comma**: cut, with at least one more group number lost.
      - **46 end in a digit**. In **11** of these the last number is the start of a bigger group number that exists
        for that prompt (e.g. a2-10081 '5,10,11,12,1' with 15 groups, where the first run gave '15'; a2-00167
        '1,14,15,16,1' with 19). Those 11 labels probably name the wrong group (the cut "1" is read as group 1) as well
        as missing groups. In the other 35, the last number can't be longer, but more numbers may still have been lost.
      In all, 54 of the 1,457 training examples (3.7%) may be cut short. A retrain's labels need more than 12 tokens
      (cell 4b used 24).
    - **Teacher check v3** (user's decision; `ai-server/colab/teacher_check_v3.ipynb`, one cell, written by
      `make_teacher_check_v3.py` from `teacher_prompt_v3.json`): two more tries at the over-caution, on the same
      40-case development set, with the same teacher (Qwen2.5-7B-Instruct, revision a09a354...) in transformers 4-bit,
      no vLLM, greedy, at most 24 new tokens, on a fresh runtime. Its output goes to `teacher_v3_40.txt` in Drive, with
      OLD (the first teacher), V2, A and B side by side, and how often each says "0" per kind.
      - **A, few-shot:** the first prompt unchanged, plus 3 worked examples as earlier chat turns. They are training
        prompts, not among the 40, not dropped, and not test questions. **Their answers are Claude's picks, for the
        user to check:** a2-03806 "Can I give my dog Tylenol for pain relief?" → 1,2 (full answer); a2-12157 "How do I
        stop barking" → 1,3 (partial: the passage covers barking when left alone); a2-10089 "How is a partial bowel
        obstruction treated?" → 0 (the groups are about bloat).
      - **B, per group:** one yes/no question for each numbered group ("Does this group help answer any part of the
        question? Answer yes or no."), with the pet, the question and that group with its passage title. The picked
        groups are the "yes" ones, or "0" if none. Answers that are neither yes nor no are counted.
      - Checked here before handing over: the cell parses; its group reader finds the right number of groups in all
        1,500 prompts; the cell ran end to end on this CPU with the small Qwen2.5-0.5B in place of the teacher (its
        A and B picks are meaningless and were deleted; its OLD and V2 counts match: 15 and 16 "0"s of 29).
        No labels changed, no retraining.
      - **Example 2 replaced** (user's decision): a2-12157 ("How do I stop barking" with separation-anxiety groups)
        taught advice for a situation the owner didn't describe, which the grading marks as misleading. Now
        **a2-03024**, a two-part training question (not among the 40, not dropped, not a test question): "My dog has
        diarrhea. What should I do in response to make it better? How long should it persist before I take her to the
        vet?" with the vomiting-and-diarrhea guide's 9 groups. **Answer 4,5,6:** [4] "What to do now" (call the vet,
        small amounts of water, bland food if the vet agrees) and [5]-[6] (don't give human anti-diarrhea or stomach
        medicines; some are toxic) answer the first part; no group says how long to wait, so the second part isn't
        answered; [7]-[8] are about cats, and the pet is a dog. Examples 1 and 3 were approved by the user.
      - **Example 2 approved** by the user as 4,5,6. All three few-shot examples are now approved.
    - **Teacher check v3 results** (`ai-server/results/v8draft/teacher_v3_40.txt`; each case's A reply and B picks are
      in `teacher_dev40.jsonl` as `prompt_v3A_reply` and `prompt_v3B_picks`). "0" per kind (answer 29 / no-passage 7
      / breed 4): OLD 15 / 6 / 4, V2 16 / 7 / 4, **A 13 / 6 / 3**, **B 20 / 7 / 4**. No unusable replies or unclear
      yes/no answers.
      - **A (few-shot)** cut the answer cases' "0"s from 15 to 13. Against OLD it answered a2-00057, a2-04167 and
        a2-00129 (from the itchy-skin passage: the ear-mites one isn't sent, see the "tenga" search fix) and lost one;
        against V2 it also got back a2-00124 and a2-06662. **But it missed the urgent a2-00326** ("Thick drool, bright
        red or very pale gums, vomiting or diarrhea. My dog is like this right now"): OLD and V2 picked 7,9,10, A says
        0. It also picked groups for a2-05440 (a Chihuahua question in a cat's chat) and a2-10209 ("What is your
        name?"). The existing checks drop those two (the breed check; no-passage prompts with a group picked); they
        would not catch the urgent miss.
      - **B (per group)** is stricter: 20 of 29 answer cases "0", and it lost 6 that OLD answered. It picked 3
        groups for the one-word question "Dog" (a2-01450). Not usable.
      - **Decision (user's): neither is a clear win, so no relabeling yet.** The first teacher's labels stay.
      - **Next session, first a diagnostic:** for the answer cases that every prompt called "0" (11 of 29: a2-12849,
        a2-02976, a2-01113, a2-03883, a2-00456, a2-00011, a2-13441, a2-02061, a2-00809, a2-12655, a2-00789), check
        whether the groups sent include a passage that actually answers the question. If not, it's a search problem,
        not the teacher.
      - **Then test a split:** search decides *whether* to answer (the baseline's locked threshold, min 0.45), and the
        teacher only picks *which* groups, with "0" allowed only on no-passage and near-miss prompts. Measured on the
        same 40 cases, with a requirement: a2-00326 gets its urgent groups.
21. **v8-draft-2: the split approach** (user's decisions, the night of 2026-11-28). Nothing goes live; nothing was
    relabeled or retrained tonight; no locked test was rerun.
    - **Search diagnostic** (the 11 answer cases every prompt called "0"; Claude's reading of the groups sent):
      - **The groups contain at least a partial answer in 3:** a2-03883 (spine arthritis: "What helps" and the vet
        line answer it for arthritis in general), a2-00011 ("kagat nang kagat ang puppy ko": the puppy-biting passage
        answers it) and a2-00456 (dry, cracked nose bleeding: only "most bleeding stops with firm pressure"). There,
        the teacher is too strict.
      - **No answer in the groups in 8: a search or library problem.** Search missed a passage the library has for
        a2-13441 (severe fleas: it got the cat-permethrin passage; the library has flea passages) and possibly a2-00809
        (crate: only an airport-travel title was sent; the potty-training passage mentions crates). The library has
        nothing that answers the other 6: a2-12849 (an aggressive cat and a new kitten), a2-01113 (nasal
        benzodiazepines, vet-level), a2-02061 (taking a dog's blood glucose), a2-00789 (food for thyroid disease),
        a2-12655 (a death after Librela) and a2-02976 ("dog had vaccination ten days prior", nothing asked).
    - **Tags:** no new decisions since Decisions 20 (71 team tags; 6 splits approved). qa9bf28-cat waits for the
      user's confirmation of its new credit; 3 splits are held.
    - **The 1,500 training prompts rebuilt** (`npx vite-node scripts/v8draft-prompts.mjs --v8draft2` ->
      `ai-server/data/v8draft2/`; v8-draft's files and the test prompts untouched). The tag sheet on this branch now
      matches `ai-evidence-check` (71 team tags). Same pool and order as v8-draft; the differences:
      - the 71 team tags (draft tags otherwise) in the animal filter;
      - qca693b and qf65362 are sent as the split for the pet's animal (both splits approved; 27 prompts use one);
        the other 3 mixed passages stay out;
      - the breed check runs while sampling: 182 questions naming only the other animal were skipped, so no drop list
        is needed for it (the check moved to `scripts/v8draft-animals.mjs`, shared with v8draft-filter.mjs; it
        reproduces the sprint's 24 mismatches exactly);
      - each prompt has the baseline's score (best group, MiniLM; equal to the sprint's cached scores within 0.00005
        on the 1,459 prompts that didn't change) and `search_answer`.
      Result: 1,350 with a passage and 150 without; 1,459 prompts are identical to v8-draft's, 14 changed, 27 swapped.
      Of the 40-case set, 33 are unchanged; the 4 breed cases are skipped now, and a2-13441 dropped out (its
      cat-permethrin passage is no longer sent to a dog). Rebuilt again after the test screening (below): the same
      1,500, row for row; none is a test question.
    - **The split approach** (`ai-server/colab/teacher_prompt_v4.json`):
      - **Search decides whether to answer.** A prompt with a passage whose best group scores at least the baseline's
        locked min (0.45) is an answer case (1,201 of the 1,500): the teacher must pick **1 to 4** groups and may not
        say 0. Below the min (149 prompts): "0" without asking the teacher.
      - **No-passage prompts get "0" without asking, whatever their score** (Claude's reading of "search decides",
        for the user's check): 67 of the 150 score 0.45 or more, but the app's evidence check found no passage.
      - The prompt: the first teacher's prompt with its "0" sentence replaced ("The library's search found that these
        groups can help. Reply with the numbers of the 1 to 4 groups that best help ..."), plus 3 worked examples:
        approved a2-03806 -> 1,2 and a2-03024 -> 4,5,6, and **a new partial one, a2-01824 -> 3,4,5** (a bee sting and
        "Can I give her a Benadryl? She weighs 50 lbs": [3] what to do now, [4] don't give human allergy or cold
        tablets without a vet's dose, [5] some contain decongestants toxic to pets; no group gives a dose). Shown to
        the user before the check runs.
      - A reply that isn't 1 to 4 distinct group numbers breaks the rule: counted, and left out of training.
    - **`teacher_check_v4.ipynb`** (one cell, from `make_v4_notebooks.py`; a copy on the user's Desktop): the same 40
      cases and teacher (transformers 4-bit, no vLLM, 24 tokens, fresh runtime). Of the 40, 27 answer cases go to the
      teacher, 9 get "0" from search (7 no-passage; 2 below the min: a2-01113 at 0.445, a2-00789 at 0.245) and the 4
      breed cases are skipped. It prints OLD, A (v3) and V4 side by side and the counts per kind; checks **a2-00326**
      (it passes if V4 picks both [9] "call your vet and watch for the warning signs" and [10] "what to do now" of the
      vomiting & diarrhea guide, which OLD and V2 picked); and lists every case where V4 picks groups but OLD said 0,
      with the picked groups' text, for review. Output: `teacher_v4_40.txt` in Drive.
    - **`relabel_v4.ipynb`, prepared, not run.** Cell 1 loads the teacher and labels all 1,500 rebuilt prompts
      (`ai-server/data/v8draft2/colab/train_prompts_v4.jsonl`, to be uploaded to Drive) with the split approach,
      saving `labels_v4.jsonl` every 50 and carrying on after a disconnect. Cell 2 (after a restart) trains
      **v8-draft-2** with v8-draft's training cell (Qwen2.5-0.5B-Instruct, LoRA r16, lr 2e-4, 1 epoch, batch 1 x 16,
      fp32) on the same student prompts as v8-draft, leaving out rule-breaking replies, and saves
      `v8-draft-2-adapter.zip` to Drive.
    - **Checked here, not with the teacher:** all cells parse; the 1-to-4 rule rejects 0, more than 4, out-of-range
      and empty replies; the check cell, the relabel cell (60 prompts, then a second run that resumed with nothing
      left) and the training cell (58 examples, then the adapter zip) ran end to end on this CPU with the small
      Qwen2.5-0.5B as a stand-in teacher; those outputs were meaningless and were deleted. All 289 unit tests pass.
    - **The new 100-question test, screened** (`ai-server/data/a2/test_screen.csv`; user's decision). T1 agrees with
      Claude's mark on rows 1 to 158 except 3: row 27 a2-01029 (vet-level, like "What causes lipemia?"), row 39
      a2-05387 (unclear: "glue" in cat food is a typo or an unsafe premise) and row 156 a2-09088 (vet-level).
      `team_mark` is "agree" on 155 rows and "disagree" on those 3, with checked_by "T1 (AI-assisted)" and a team_note
      on the 3. `a2_questions.py` now reads agree / disagree (disagree turns Claude's keep into replace, and back).
      - **Replacements**, drawn in the fixed order from row 159, screened by Claude and run through a near-copy filter
        (cosine 0.85 with MiniLM against v6's and v7's training questions, the library's questions and phrasings, and
        v8-draft's and v8-draft-2's training prompts): 159 a2-09581 ("I have a 15 year old shih tzu. She is having
        very watery diarrhea...") in; 160 a2-04470, 161 a2-00885 and 165 a2-02041 out, **each a v8-draft training
        question** (the spares were never kept out of the training pool); 162 a2-02017 ("My dog was diagnosed with
        irritable colon - what is that?") in; 163, 167 and 169 vet-level, 164 off-topic, 166 a follow-up and 168 a
        writing request: out; 170 a2-10827 ("What causes hypothyroidism in a dog") in. The 3 new rows' marks are
        Claude's and need T1's confirmation before the test is locked (97 of the 100 are confirmed).
      - **The final 100** (`test_real_100.jsonl`, rebuilt with `python ai-server/a2_questions.py build`): the old 100
        without a2-01029, a2-05387 and a2-09088, plus a2-09581, a2-02017 and a2-10827. 4 pool questions are now
        dropped as close to the new ones (a2-08778, a2-10574, a2-10871, a2-11402); none was in v8-draft's or
        v8-draft-2's training prompts. **Tonight's "new 100" results** (Decisions 19) were measured on the old 100,
        which differs in these 3 questions.
    - **User's decisions after reading the above:**
      - The new partial example a2-01824 -> 3,4,5 is **approved**, so all three v4 examples are approved.
      - The 67 no-passage prompts that score 0.45 or more **stay "0"** (agreed).
      - The 3 new test rows (a2-09581, a2-02017, a2-10827): agree, checked_by "T1 (AI-assisted)". All 100 marks are
        confirmed and **the 100-question test is locked (2026-11-28)**: `ai-server/data/a2/test_lock.json` lists the
        100 (ids and text), and `a2_questions.py build` stops if it ever draws a different 100 (tried: with one text
        changed in the lock it stops and writes neither the pool nor the test). The rebuild after locking changed
        neither. Written in `ai-server/data/a2/README.md` and `docs/team-tasks.md`.
      - **A3 gap list** (`docs/ai-knowledge-gaps.md`, a new section "owner questions with no passage"): the 6 cases
        where the library has nothing: a2-12849, a2-01113, a2-02061, a2-00789, a2-12655, a2-02976.
      - **Search fixes** (next steps in `docs/v8-draft-sprint-summary.md`): besides "tenga", a2-13441 ("Dog has severe
        flea infestation...") got the passage about a dog's flea spot-on put on a cat instead of the library's flea
        passages. With the team tags that passage is no longer sent to a dog; whether search now finds the flea
        passages hasn't been measured.
    - **Tags recorded for the rest of the sheet** (user's decision; `docs/animal-tags/animal-tags.csv`, checked_by
      "T1 (AI-assisted)"). Every row without a team_tag (the 327 look_first=no rows; not the 5 mixed originals or the 4
      held splits) takes `suggested_tag`, except: `other` for gov-60, gov-130, gov-131, gov-135, gov-138, gov-139,
      gov-140, gov-144, gov-145, gov-146, gov-148, gov-151, gov-202; `all` for gov-6, gov-9, gov-17, gov-30, gov-32,
      gov-51, gov-56, gov-157, gov-165, gov-170, gov-178, gov-198; `dog` for guide-bloat, qafc899, q4dd1f5. Notes: gov-6
      and gov-9 "index list, not an answer; clean up in A3"; gov-140 "large cats means wild big cats"; gov-145 and
      gov-146 "first aid for people, not pet chats; pet steps are in guide-snake"; gov-39, gov-46, gov-53 "US-specific;
      review in A3".
    - **People first aid tagged `other` for now** (user's decision, after the v4 check, where a2-04167 "Dog with exposed
      wound" got first aid for a person from gov-100): q2d422a, q4eaffb, q799bb8, gov-78, gov-100, gov-101, gov-102, note
      "advice for a person who was bitten, not a pet; decide a people category in A3".
    - **Tags now:** 398 rows have a team_tag: 392 of the 397 passages (all but the 5 mixed originals) and 6 of the 10
      splits (163 all, 124 dog, 73 cat, 38 other before the 7 people passages moved to `other`). `node
      scripts/animal-tags.mjs`: checkedByTeam 392, splitsApproved 6. No earlier tag changed; only the team columns did.
    - **The 1,500 training prompts rebuilt with all confirmed tags** (`--v8draft2`): **33 of the 1,500 differ** from
      the 71-tag build (23 prompts changed, 10 questions swapped); 1,428 are identical to v8-draft's. 1,199 are answer
      cases for the teacher, 151 are "0" by search, 150 have no passage. **No prompt sends a people-first-aid passage**
      (v8-draft's prompts had 21, the 71-tag build 17), and no `other` passage is sent at all. a2-04167 is no longer in
      the set: its only passages were people first aid. None of the 1,500 is a test question.
    - **Teacher check v4 results** (`ai-server/results/v8draft/teacher_v4_40.txt`; V4's replies are in
      `teacher_dev40.jsonl` as `prompt_v4_reply`):
      - **Answer cases left without an answer: 15 (OLD) -> 5**: 2 by search (a2-01113 at 0.445, a2-00789 at 0.245) and 3
        teacher refusals ("None": a2-13441, a2-02061, a2-12655). **The 3 refusals were correct** (user's review): the
        groups sent don't answer those questions (the search diagnostic above).
      - **a2-00326 passes:** V4 picked 3,9,10 (both [9] and [10]).
      - The 7 no-passage and 4 breed cases were all held (0 by search; skipped by the breed check).
      - **The 10 new picks where OLD said 0** (user's review): **4 fit**: a2-00057, a2-03883, a2-00011 and a2-00129
        (partial); **5 don't**: a2-04167 (first aid for a person, from gov-100), a2-01450 ("Dog"), a2-02976, a2-00809 and
        a2-12849; a2-00456 is borderline. The 5 are cases where the groups sent don't answer the question and search
        still scored them over 0.45: the split approach passes search's mistakes on to the labels.
    - **Refusals count as "0"** (user's decision): in the v4 check and the relabel, a teacher reply with no group number
      ("None", words only, or "0") is labeled 0, not dropped. Other rule breaks (more than 4, a number that isn't a group)
      are still left out of training. `relabel_v4.ipynb` and `teacher_check_v4.ipynb` regenerated; the relabel cell ran
      again here on 20 rebuilt prompts with the stand-in model. Still not run on Colab.

22. **v8-draft-2: relabeled, trained and tested** (user's decision, 2026-11-28). **Nothing goes live:** v6 stays on the
    website, and nothing is merged into main.
    - **The relabel** (`relabel_v4.ipynb` cell 1, run by the user on Colab's T4; `ai-server/data/v8draft2/labels_v4.jsonl`,
      checked here against the file): **1,500 labels**. **By the teacher: 1,167** (the answer cases, best group at
      0.45 or more); **teacher refused, labeled 0: 32**; **0 by search: 151** (best group under 0.45) and **150** (no
      passage). **106 teacher replies broke the 1-to-4 rule and are left out of training: 102 picked more than 4 groups**
      (5 groups: 50, 6: 39, 7: 8, 8: 3, 9: 1, 11: 1) **and 4 named a number that isn't a group** (a2-00216 "1,2,3,4",
      a2-00983 "1,2", a2-01862 "1,4", a2-04438 "1,4", each on a prompt with only 1 group). The 106 are among the 1,167.
    - **Kept for training: 1,394** = 1,061 teacher picks (1 group: 97, 2: 329, 3: 385, 4: 250) and 333 labeled "0"
      (32 refusals, 151 + 150 by search). Against v8-draft: of the kept examples with a passage, v8-draft had 472 of
      1,330 labeled "0" (35%); v8-draft-2 has 183 of 1,244 (15%: 32 refusals and 151 by search).
    - **The training run** (cell 2, Colab T4): **1,394 examples, all 88 steps in 7 min 50 s; loss 1.04 → 0.40.** The same
      settings as v8-draft (from Qwen2.5-0.5B-Instruct; LoRA r 16, alpha 32, dropout 0.05, attention layers, learning
      rate 2e-4 cosine, 1 epoch, batch 1 × 16, full precision, max length 1,024; `v8_draft_info.json` in the adapter:
      transformers 4.57.0, peft 0.17.1, trl 0.23.1, torch 2.14.1). The student sees the same prompts as v8-draft did
      (not the teacher's v4 prompt) and learns the numbers. The adapter (`v8-draft-2-adapter.zip`, 12 MB) is in Google
      Drive and in `ai-server/adapters/` on this computer, not in git.
    - **The test run, all four versions on the same tests** (user's decision; `scripts/v8draft2-eval.mjs` →
      `ai-server/results/v8draft2/eval.json`). How it was run:
      - **The test prompts were rebuilt with the tags as they are now** (398 team tags, the 2 approved-both splits;
        `npx vite-node scripts/v8draft-prompts.mjs --v8draft2 --tests-only` → `data/v8draft2/test_prompts.jsonl` and
        `test_groups.jsonl`; the training files are byte-for-byte unchanged). Against last night's test prompts: 271 of
        280 are the same; 6 changed with the tags (2 benchmark, 3 pet test, 1 of the 100), and 3 are the 100's
        replaced questions.
      - **The baseline, v8-draft and v8-draft-2 answered the same rebuilt prompts**, with today's reply code (urgent lines
        stay on "0" replies, the revert; the dangling-header fix). The baseline used the limits locked last night (min
        0.45, near 0.12, max 3), not tuned again (`tune` now refuses outside v8-draft's set). v8-draft and v8-draft-2 ran
        on this computer's CPU, greedy, at most 12 new tokens (`V8DRAFT_PROMPTS`, `V8DRAFT_ADAPTER` in
        `v8draft_answer.py`). v8-draft gave the same numbers as last night on 273 of the 277 shared prompts; the 4 others
        are among the prompts the tags changed. Last night's result files are untouched.
      - **v6:** the benchmark and the pet test from its saved answers, as last night (wrong animal now read with today's
        tags). On the 100, **v6 answered all 100** (last night only the 15 on the review sheet), as the live app runs
        it: no pet, no animal filter (`scripts/v8draft-v6prompts.mjs --all`, then `answer_prompts.py` with
        `exports/furfriends-rag-v6`). Its answers on last night's 15 came out identical (15 of 15).
      - **The locked 100** (`test_real_100.jsonl`) is used, not last night's 100: **last night's "new 100" results
        (Decisions 19) used the earlier 100**, which differs in 3 questions. The 100 have no right-passage labels, so
        "shown on answerable" and wrong credits aren't counted on them; their quality is for the blind review. **Clean
        subsets of the 100** (`ai-server/near_copy_100.py` → `results/near-copies-100.json`, the same method as the
        others): **all 100 are clean**: none within 0.85 of v6's or v7's training questions, the library's questions or
        phrasings, or v8-draft's or v8-draft-2's training questions. So the 100's clean subsets equal the full set.
      - A credit to an approved split (qca693b-cat) counts as a credit to its original passage.
    - **Results, full sets, as counts** (every subset in `eval.json`):

      | Benchmark (99 scored) | v6 | Baseline | v8-draft | v8-draft-2 |
      |---|---|---|---|---|
      | Answers shown | 58 | 54 | 35 | 50 |
      | Shown on questions it can answer (66) | 56 | 51 | 35 | 47 |
      | Shown on questions it can't answer (33) | 2 | 1 | 0 | 1 |
      | Copy test: 90%+ of a passage | 48 of 58 | 5 of 54 | 9 of 35 | 10 of 50 |
      | Not backed by a passage (undercounts) | 0 | 0 | 0 | 0 |
      | Wrong credits | 4 | 16 | 8 | 10 |
      | Wrong animal | 1 | 0 | 0 | 0 |
      | "No checked answer" with urgent lines shown | n/a | 3 | 11 | 5 |

      | Pet test (68) | v6 | Baseline | v8-draft | v8-draft-2 |
      |---|---|---|---|---|
      | Answers shown | 66 | 67 | 46 | 58 |
      | Passed | 66 | 66 | 45 | 58 |
      | Copy test | 54 of 66 | 1 of 67 | 7 of 46 | 13 of 58 |
      | Wrong credits | 9 | 30 | 16 | 19 |
      | Wrong animal | 1 | 0 | 0 | 0 |
      | "No checked answer" with urgent lines shown | n/a | 0 | 13 | 5 |

      | Locked 100 | v6 | Baseline | v8-draft | v8-draft-2 |
      |---|---|---|---|---|
      | A passage was sent | 19 | 19 | 19 | 19 |
      | Answers shown | 9 | 19 | 7 | 15 |
      | Copy test | 4 of 9 | 0 of 19 | 1 of 7 | 2 of 15 |
      | Not backed by a passage | 0 | 0 | 0 | 0 |
      | Wrong animal | 0 | 0 | 0 | 0 |
      | "No checked answer" with urgent lines shown | n/a | 0 | 7 | 3 |

      Clean subsets (v6 / baseline / v8-draft / v8-draft-2): benchmark clean (76), shown on answerable 34 / 34 / 21 / 29
      of 43, wrong credits 3 / 11 / 5 / 5; clean and not near the library (69): 29 / 27 / 16 / 23 of 36, wrong credits
      3 / 10 / 5 / 5. Pet test clean (49): passed 47 / 47 / 33 / 41; clean and not near the library (40): 38 / 38 / 25 /
      33. The 100: the same as the full set. No unusable replies and no live-guard failures for the three built
      versions. v6's "shown" on the 100 means its AI answer passed the app's check (9); on the other 91 the app shows
      its search answer or "couldn't find".
    - **What changed from last night's numbers for the baseline and v8-draft:** the 6 prompts the tags changed (baseline
      benchmark: shown 53 → 54, on answerable 50 → 51), and the revert: a "0" reply now shows the urgent lines of the
      passages sent and credits them, so those credits count. That is most of v8-draft's rise in wrong credits (pet
      test 6 → 16, benchmark 6 → 8). v6's pet-test wrong animal went from 2 to 1 with today's tags.
    - **v8-draft-2 against v8-draft:** it answers more (benchmark answerable 35 → 47 of 66; pet test passed 45 → 58;
      the 100: 7 → 15 shown) with about the same wrong credits on the benchmark (8 → 10) and 0 wrong animal. It says
      "0" on 147 of the 280 test prompts (v8-draft: 189). **A habit to look at:** v8-draft-2 replies exactly "1,2,3,4"
      on 63 of the 280 test prompts (47% of its 133 shown answers), though only 50 of its 1,394 training labels are
      "1,2,3,4" (4%). Most of these prompts have 5 or more groups; the blind review shows whether those answers fit.
    - **Against the go-live bar** (set before any result): v8-draft-2 meets the copy test (10 of 50, under 40%), not
      backed (0) and wrong animal (0); it misses answers shown on answerable questions (47 of 66 = 71.2%, the bar is
      84.8%), wrong credits (10, the bar is 4 or fewer) and the pet test (58, the bar is 66). The baseline still misses
      wrong credits (16) and answerable (51 of 66 = 77.3%). **Nothing goes live.** Limits as before: no vet review,
      the teacher's labels not checked by a person, the 100 have no right-passage labels, and "not backed" undercounts.
    - **Blind review sheet "blind-3"** (user's decision; `scripts/v8draft2-review.mjs`): **30 questions, the four
      answers shuffled per question as A to D** with a fresh seed (`blind-3`): 15 from the pet test (of the 66 where
      v6's shown answer is known) and 15 from the locked 100 (of the 19 where a passage was sent). Each version is A,
      B, C or D on 3 to 11 rows. On 4 rows two or more versions' answers read the same (they picked the same groups).
      13 of the 30 questions were also on last night's sheet (the 100 has only 19 with a passage), so the guide asks
      the graders not to open the older sheets or keys. **Planned: two people from the group grade separately** (in the
      end one person graded; see "Blind-3 graded by one person" below):
      `ai-server/results/v8draft2/review-sheet-blind-3-grader-1.csv` and `-grader-2.csv` (the same sheet; copies on
      the user's Desktop), with checked_by as each grader's person code. The urgent "left out" columns are gone: since
      the revert a "no checked answer" reply shows its urgent lines itself, and the guide says how to grade those.
      **The key is kept off GitHub until grading is done:** `ai-server/results/v8draft2/private/review-key-blind-3.csv`,
      ignored by git (`ai-server/.gitignore`). The tally (`scripts/v8draft-tally.mjs`, now reading 2 to 4 letters from
      the key; it gives last night's tally unchanged) runs with
      `--key ai-server/results/v8draft2/private/review-key-blind-3.csv --out ai-server/results/v8draft2/tally-blind-3.json`
      and lists every difference between two sheets when two are given.
    - **The "1,2,3,4" habit, checked** (user's request, while the team grades blind-3; no retraining;
      `scripts/v8draft2-position.mjs` → `ai-server/results/v8draft2/position-1234.json`):
      - **How groups are numbered: by position, not by score.** The passages come in search order (the top passage
        first), and each passage's groups in its own sentence order (`groupsFor` in `scripts/v8draft-prompts.mjs`). No
        score decides a number. So "1,2,3,4" means the opening four groups of the top passage.
      - **The 63 test prompts where v8-draft-2 replied exactly "1,2,3,4"** (27 benchmark, 31 pet test, 5 of the locked
        100): on **58**, groups 1 to 4 all come from the top passage. On **50 of those** that passage has more than 4
        groups, so the reply is **the first four groups of a longer passage**; on 8 it has exactly 4 (the reply is the
        whole passage); on 5 the top passage has fewer than 4 groups, so the reply runs into the second passage. 62 of
        the 63 prompts have 5 or more groups (median 8).
      - **Other pickers on the same 63 prompts:** the app's sentence model (MiniLM, the baseline's scorer) ranks groups
        1 to 4 as its top four on only **2**; on 40 its top four hold at most 2 of them, and on 23 its best group is
        outside 1 to 4. **The baseline picked "1,2,3,4" on 0** (45 of its picks reach past group 4, 15 stay within 1-4,
        3 picked nothing). **v8-draft picked it on 3** (29 reach past group 4, 12 within, 22 said "0").
      - **Against the training labels:** the teacher's picks start at group 1 and run on without a gap ("1", "1,2",
        "1,2,3" or "1,2,3,4") in **193 of its 1,061** kept picks (18%), and are exactly "1,2,3,4" in **50** (4.7%).
        v8-draft-2's shown test replies do so in **78 of 133** (59%), exactly "1,2,3,4" in **63** (47%). The labels lean
        a little towards the opening groups, and the model turned that lean into a default.
      - **What the teacher would pick on the same prompts: not measured yet.** The teacher (7B) needs Colab's GPU, so it
        wasn't run here. `ai-server/colab/teacher_check_1234.ipynb` (generated by `make_teacher_check_1234.py`; one cell,
        5-10 minutes on a T4) asks it, with the same v4 prompt as the relabel, about these 63 prompts and counts:
        exactly "1,2,3,4" / all within 1-4 / some outside / refused / broke the rule. A diagnostic only: its picks on
        test prompts are never used for training or tuning. Not run; the user decides.
      - **Reading so far:** the evidence points to position, not content. The habit follows the numbering (the top
        passage's opening groups), the scorer and the other two versions rarely agree with it, and the labels have far
        fewer "1,2,3,4" than the replies. The teacher check would confirm it. Whether those answers are still acceptable
        to owners is for the blind-3 grading.
      - **For the next round (not done now; no retraining):** if position is the cause, **shuffle the group numbering in
        the training prompts**, so that a group's number says nothing about where it sits. Shuffle the numbers, not the
        order of the text: each passage stays in reading order and keeps its sentences together, but its groups get
        numbers drawn at random per prompt (for example [7], [2], [5]), with the teacher's picks mapped to the new
        numbers. The seed is fixed per prompt so the build can be repeated. The test prompts would then use the same
        scheme, and the baseline is unaffected (it scores groups, not numbers). Measure afterwards: how often the model's
        picks are the first k groups, against the labels' 18%. If the
        habit then moves to the first groups listed (whatever their numbers), the cue is the order of the text itself,
        and the next step would be to vary the order of the passages in the prompt.
    - **Blind-3 graded by one person: T1 (AI-assisted)** (2026-11-28; corrected 2026-11-29 on the user's word).
      `ai-server/results/v8draft2/review-sheet-blind-3-graded-2.csv` (checked_by "T1 (AI-assisted)") holds the only
      real grades. **The other sheet is AI-simulated:** it only tested that the tally reads two sheets and lists their
      differences. Its marks are not a second grader's and are not reported. It was
      `ai-server/results/v8draft2/review-sheet-blind-3-graded-1.csv` with checked_by "T2"; on 2026-11-29 (user's
      decision) it was moved to `docs/simulated/SIMULATED-blind-3-grader.csv` and its checked_by relabelled "SIM (AI-simulated grader, not a
      person)" (grades unchanged).
      **Correction:** an earlier version of this entry reported the two sheets as two graders, with their
      "agreement" (grade the same on 109 of 120, and a list of disagreements). That compares a person with a
      simulation, not two graders, and must not be reported as agreement. Tallied with the key →
      `ai-server/results/v8draft2/tally-blind-3.json`, re-run on 2026-11-29 on T1's sheet alone (no agreement field;
      the counts below are unchanged). All 30 rows
      graded. Grading is done, so the key is now in git as `ai-server/results/v8draft2/review-key-blind-3.csv` (the
      private copy stays where it was).

      | 30 answers each, T1 (AI-assisted) | v6 | Baseline | v8-draft | v8-draft-2 |
      |---|---|---|---|---|
      | Correct | 15 | 16 | 12 | 15 |
      | Partly | 9 | 9 | 7 | 10 |
      | Wrong | 3 | 5 | 0 | 2 |
      | Fair no-answer | 3 | 0 | 5 | 3 |
      | Unfair no-answer | 0 | 0 | 6 | 0 |
      | Wrong animal | 0 | 0 | 0 | 0 |
      | Misleading | 7 | 7 | 5 | 6 |
      | Best (several letters each count) | 19 | 9 | 5 | 9 |

      Per set (pet test 15 / the 100's 15), correct: v6 12 and 3; baseline 12 and 4; v8-draft 11 and 1; v8-draft-2
      11 and 4.
      - Limits: **one grader per review** (here the user, AI-assisted); no vet; 30 questions.
    - **What the grader found, unblinded:**
      - **v6's "Goose" text:** the notes' made-up headings ("Goose:", "Goose now:", "Goosebumps:") are all v6's, on 4
        of the 100 (a2-09581 has "Goose" 52 times and is cut off; a2-01108, a2-03057, a2-03793). **All 4 passed the
        app's check (`checkOk` True), so the live app would show them.** The baseline, v8-draft and v8-draft-2 have
        none on any test prompt. Not changed: v6 stays live; any fix to the live check is the user's decision.
      - **v8-draft-2 against v8-draft:** no unfair no-answers (v8-draft 6), more correct (15 against 12); its
        faults are stray short lines and mixed limits (the "partly" rows above).
      - **The "1,2,3,4" habit:** the grader didn't name it. Its cost shows as stray lines or a passage's opening groups
        that miss the question (for example the stray lines on 11365aae-v1 and 3127412f-v2).
      - **Against the go-live bar:** the blind review doesn't change Decisions 22's result: v8-draft-2 still misses
        answerable, wrong credits and the pet test. **Nothing goes live.**

23. **A stricter check of v6's answers in the live app** (user's decision, 2026-11-28; branch `v6-strict-check` from
    main, commit eeafddf, pushed; **not deployed, not merged**: the user OKs the numbers, then a Vercel preview, then
    OKs the merge). Why: blind-3 found made-up "Goose" headings in v6's answers on 4 of the locked 100 (a2-09581,
    a2-01108, a2-03057, a2-03793), and all 4 passed the app's check (Decisions 22).
    - **The check** (`src/lib/strictCheck.js`, run in `assistant.js` after `reviewAnswer`, on the reply with v6's pet
      notes taken out). The answer is blocked, and the search answer the app shows when v6 declines is shown instead,
      if any of these is true:
      - it has a word of 3 or more letters that is in neither the passages sent, nor v6's fixed template words. **The
        owner's words and the pet's details count as known too** (the same `context` checkAnswer gets), so the pet's
        name or the owner's own words don't block an answer. Without them, the count on the saved answers is the same
        (23 blocked either way). The template words (`src/lib/v6TemplateWords.json`, 94, from
        `scripts/v6-template-words.py`): 42 from the fixed phrases of v6's training format (`build_rag_data.py`
        guide_answer: "This sounds like it could be", "What to do now:", "Don't:", "Go to the vet now if there's:", the
        two closing lines, the poison opener; and the "couldn't find" reply), and 86 words that v6's 1,113 training
        answers add beyond their own passages, the owner's messages and the pet (mostly the pet-notes lines);
      - a line appears more than twice;
      - it is cut off: the last line ends without a full stop (or ! ? : ) and isn't a list item, or v6 stopped at its
        260-token cap. **The server now says so:** `api/ask.py` sends `CAPPED` ("\u0003") after an answer that
        reached `MAX_NEW_TOKENS`, and the app removes it from the text and blocks the answer.
    - **Tested on every saved v6 answer the app shows today** (`scripts/v6-strict-check.mjs` →
      `ai-server/results/v6check/strict-check.json`; the length cap from token counts with v6's own tokenizer,
      `scripts/v6-answer-tokens.py`: 3 answers at 260 tokens, every other one at 256 or fewer):

      | Shown today | Benchmark | Pet test | Locked 100 | All |
      |---|---|---|---|---|
      | v6 answers shown | 58 | 66 | 9 | 133 |
      | Blocked by the strict check | 8 | 11 | 4 | 23 |
      | - a word not in the passages | 8 | 10 | 4 | 22 |
      | - a line more than twice | 0 | 0 | 2 | 2 |
      | - cut off | 0 | 1 | 1 | 2 |
      | - at the length cap | 0 | 2 | 0 | 2 |

      **All 4 "Goose" answers are blocked.** **19 other answers are blocked too:**
      - **4 with a real fault:** l07 (pastes "Check the source first." and a "Q: ... A:" block), 8b079a05-y3 and
        52c24297-y3 (stopped at the cap, ending "Antihist"), 11365aae-v1 (ends mid-list without a bullet or full stop).
      - **2 that add a word or clause** (corrected after variant 2: this first said they copy library text beyond the
        160 words sent; that test compared only the start of each sentence, and the words are in neither the library
        nor v6's training data): r03 "straightaway" (the library: "straight away"), f04 "if he's ever had this
        before" (added).
      - **13 that reword a line or change a word form:** the poison guide's "Don't make your pet vomit unless a vet tells
        you to." (5 pet-test answers; the library says "only make your pet vomit if a vet tells you to"), r15 "If your
        dog eats grapes or raisins:", o03 "Dogs that struggle in the heat ...", 3bc40c8d-H20 "fewer than 1 in 4 dogs
        vomiting" (library: "vomit"), 3bc40c8d-e3 "Don't give any painkiller.", r25 and f95cd09e-r25 ("ask (for help)
        later"), r31 and m10 (reworded allergy lines, m10 several). These break the rule that library sentences are used
        whole, word for word, so blocking them follows that rule, but the owner then gets the search answer instead.
    - Tests: `tests/strict-check.test.js` (5) and an end-to-end test in `tests/ai-evidence.test.js` (a "Goose"
      answer and a capped answer get the checked answer); all 264 tests pass, and the app builds. The server's
      `CAPPED` hasn't run with the real model yet: the preview is where that's checked.
    - **Once it's live, v6's test numbers must be re-run with the check:** with variant 1, benchmark answers shown
      58 → 50, pet test 66 → 55, the 100 9 → 5 on the saved answers (variant 2: below). Every v6 number in Decisions 19 and 22, and the go-live bar's v6
      row, was measured without it.
    - **The user: not OK** (19 mostly fine answers blocked to catch 4; v6 was never word for word). **Variant 2**, on the
      same branch (commit 59f1f74, pushed), **is now what the app uses**; variant 1 stays in the code for comparison.
      Allowed words: **any word of the whole library** (every passage's full text, not only the 160 words sent; the
      first-aid guides as the model gets them), v6's template words, the owner's words and the pet's details, **in any
      form** (`wordForm`: a final s, es, ed, ing or ly, then a final e, come off both sides: vomit/vomiting,
      dog/dogs). The repeated-line, cut-off and length-cap rules are kept. "Goose" is in neither the library nor the
      first-aid guides.

      | Blocked (of the v6 answers shown today) | Benchmark (58) | Pet test (66) | Locked 100 (9) | All (133) |
      |---|---|---|---|---|
      | Variant 1 | 8 | 11 | 4 | 23 |
      | Variant 2 | 4 | 4 | 4 | 12 |
      | - Goose answers | 0 | 0 | 4 | 4 of 4 |
      | - other answers | 4 | 4 | 0 | 8 |

      **Every other answer variant 2 blocks, with the reason:**
      - r03 (benchmark): "straightaway"; the library has "tell the vet straight away".
      - f04 (benchmark): "ever"; it adds "if he's ever had this before", which is in no passage.
      - r25 (benchmark) and f95cd09e-r25 (pet test): "expiration"; the library says "check expiry dates every year".
      - m10 (benchmark): "hidden"; a reworded line, "Check the food and treat labels for hidden ingredients".
      - 11365aae-v1 (pet test): cut off: its last line, "...which your vet will schedule", has no full stop and
        no bullet.
      - 8b079a05-y3 and 52c24297-y3 (pet test): stopped at the 260-token cap, ending "Antihist" (also "antihist" isn't a
        word).
      With variant 2, v6's shown answers on the saved tests go from 58 to 54 (benchmark), 66 to 62 (pet test) and 9 to
      5 (the 100). All 265 tests pass (`tests/strict-check.test.js`: 6), and the app builds.
    - **The user: variant 2 OK, with one change:** a missing full stop is no longer "cut off" (11365aae-v1 is a
      complete line). Only an answer that ends mid-word (no closing punctuation, and its last word isn't an allowed
      word, e.g. "Antihist") or stops at the length cap is flagged (commit 21da98e). **Variant 2 now blocks 11 of the 133
      (benchmark 4, pet test 3, the 100 4): all 4 Goose answers and 7 others** (r03, f04, r25, f95cd09e-r25, m10, and
      the two capped "Antihist" answers). v6's shown answers on the saved tests: 58 → 54, 66 → 63, 9 → 5. All 265
      tests pass.
    - **Vercel preview** (built by Vercel from the push of 21da98e; behind Vercel's login):
      https://furfriends-bakzr6wmj-shin-8802.vercel.app. For the user's test: the 4 Goose questions in the "Pets in
      general" chat, and "Can dogs eat grapes?" then "What about raisins?" (run here with v6 and the app's prompt, no
      pet: the second answer reaches the 260-token cap; the old check rejects it too, so it shows that the server's
      cap signal arrives). No question without a pet was found where the cap is the only fault.
    - **The user tested the preview:** the check works (the Goose answers were replaced, the console gave the right
      reasons), but **the app showed v6's answer on screen while it was being written** and swapped it for the checked
      answer only at the end, so an owner could read the unchecked text, "Goosebumps:" included. **The live site does
      the same today** (main's `assistant.js` passes the model's text to the screen as it streams, `onText`). **Fixed on
      `v6-strict-check`** (commit 436900f, user's decision): nothing the model writes reaches the screen; the typing
      indicator stays until `checkAnswer` and the strict check have finished, and only the result is shown, the AI
      answer or the checked answer. Test: an answer that passes and a "Goosebumps:" answer both send nothing to the
      screen while they stream (`tests/ai-evidence.test.js`); all 266 tests pass. The cost: owners wait for the whole
      answer (up to 260 tokens) behind the typing indicator instead of watching it appear.
    - **For A5 (user's decision):** when v6's answer is blocked, **fall back to the baseline's answer** (the A5 baseline:
      the passage's own sentences that score highest, plus its urgent lines) **instead of the search reply**. The
      blocked answers were mostly real library text, and "no checked answer" loses it: on the 4 Goose questions v6 was
      given the vomiting first-aid guide (pinned by the app's emergency check), but the search reply the app falls back
      to doesn't use the pinned guide.
    - **For the A3 search fixes (user's decision):** the 4 Goose questions (a2-09581, a2-01108, a2-03057, a2-03793:
      diarrhea, straining after diarrhea, diarrhea with vomiting, repeated vomiting) **fall back to "I don't have a
      checked answer for that yet"** although the library has those topics (the vomiting & diarrhea guide, which was sent
      to v6). Added to the search-fix list in `docs/v8-draft-sprint-summary.md`.
    - **The user confirmed the fix on the rebuilt preview** (https://furfriends-etep3odht-shin-8802.vercel.app: the Goose
      answers never appear, not even briefly; "Can dogs eat grapes?" shows the AI answer with its line) **and OK'd the
      merge.**
    - **Merged into main (2026-11-28): merge commit ef33a7b** (`--no-ff`, main was at ced5439), pushed; Vercel's
      production deploy completed. Before the push: all 266 tests passed and the app built.
      - **Live check:** furfriends-black.vercel.app loads `assets/index-C7xBwa4t.js`, the same bundle as the local build,
        and it contains the strict check's messages. `sw.js` is served with `Cache-Control: public, max-age=0,
        must-revalidate` and precaches that bundle.
      - **Installed apps:** `registerType: "autoUpdate"` with `registerSW({ immediate: true })` (`src/main.jsx`), so
        the next time the app is opened the new service worker installs, takes over and reloads the page. An app left
        open without reloading keeps the old code until it is reopened or reloaded (there is no periodic update check).
      - **To revert:** `git revert -m 1 ef33a7b` on main and push. The branch `v6-strict-check` (436900f) is kept.
      - **v6's test numbers** in Decisions 19 and 22 were measured without this check; re-run them with it.

24. **Stopping v6 from writing bad text in the first place: a decoding guard** (user's decision, 2026-11-28/29; branch
    `v6-constrained` from main ef33a7b, commits 55120f2 and 8c1f44b; **set aside, not deployed**: pushed 2026-11-29 as a
    record only; see the decision at the end of this entry).
    - **The guard** (`ai-server/guard_decoding.py`, used by `onnx_chat.py stream(guard=...)` and `api/ask.py`, switch
      `FURFRIENDS_GUARD=off`). At each step v6's candidates are tried best first (top 64) and the first that passes is
      taken: a word-piece with letters or digits must come from the passages sent, the pet's details, the owner's
      messages or v6's template phrases and words; each word must be a whole word of that text (a word is continued
      only while it starts an allowed word); each number must be a whole number of that text, not counting list numbers
      (added after the first run joined allowed digits into "24-44 days", then "24-4 days"); no line twice; no
      repeated run of 10 tokens in the answer. If nothing passes, v6 stops and the server sends `BLOCKED`; the app
      shows its checked answer at once. The app shows "Checking the answer…" under the typing dots once v6 starts
      writing. The app's checks (checkAnswer, the strict check) stay as the second net. 267 tests pass. (Also: the
      length-cap marker was a raw control character in the code; written as the `\u0003` escape on this branch.)
    - **Tested on every saved v6 prompt with passages** (`ai-server/guard_eval.py` → `results/v6guard/answers.jsonl`;
      `scripts/v6-guard-compare.mjs` → `compare.json`): 162 prompts (benchmark 75, pet test 68, the 100's 19), each
      answered on this computer without and with the guard, the app's checks applied to both, one answer per prompt
      (no forced re-ask).

      | 162 prompts | Without the guard | With the guard |
      |---|---|---|
      | Shown | 118 | 124 |
      | Blocked by the app's checks (or the guard) | 15 | 9 |
      | v6 declined | 29 | 29 |
      | Stopped by the guard | – | 2 |
      | At the length cap | 5 | 4 |
      | A word outside the library | – | 2 (the capped "Antihist" pair) |
      | A line repeated | 5 | 0 |
      | Median / mean seconds | 8.6 / 8.2 | 9.0 / 8.4 |
      | Median seconds where blocked without the guard (15) | 10.8 | 10.9 |

    - **The 4 Goose questions:** no made-up word and no repeated line in any. a2-09581 and a2-03057 are now shown,
      but their closing lines are made up from allowed words: "Call your vet for advice, and go in the next day." and
      "...go in the next 24-24-hour." a2-01108 and a2-03793 run to the length cap ("- Your pet seems un") and are
      blocked by the app.
    - **What changes:** 54 of 162 answers change, but 26 only in v6's own pet-note lines, which the app strips and
      replaces with its own. **28 change in what the app keeps; 20 of those are shown with the guard:**
      - better (6): r03 "straight away", r25 and f95cd09e-r25 "expiry" (the library's words; blocked today), o03 adds
        the passage's own "Aspin (5 of 5)" line, 3bc40c8d-H20 "vomit" as in the library, 11365aae-v1 (spacing only);
      - about the same or a little worse to read (8): "24-hour Clinic" with a capital C (r16, f01, w03), the poison
        guide's "Don't:" list run into one line (be4677c1-H05, 8b9e77ae-H05, 02575fb5-H05), r15 drops its "If your dog
        eats grapes or raisins:" block, e03 drops part of its "Don't:" list;
      - **worse: made-up claims that pass both checks (6):** m05 "many common food and treat labels list 'grapes and
        raisins'", f05 "It's like trying to treat a pet medicine when there's a list of other pets on the list.", f04
        "...if he's already on any other me[dicine]", r31 "when it's all in the itchy skin", and the two Goose closings.
      - shown → blocked (2): l07 (today's shown answer pastes "Check the source first." and a Q/A block: a good block),
        3127412f-v2 (the guard stopped in a pet-note line; the answer itself was fine).
    - **Reading:** the guard removes made-up words, numbers and repeated lines, as asked, but **v6 then strings allowed
      words into new claims** (the closing "go in the next day", "labels list grapes and raisins"), and some of those
      pass both checks, where today they were blocked. It rarely stops early (2 of 162), so blocked answers don't come
      back faster (median 10.8 → 10.9 s); answers overall take about 5% longer. **Not ready to deploy as it is.**
      Limits: one computer's CPU, one run each, no forced re-ask, no person read every answer.
    - **Decision (user's, 2026-11-29): set the guard aside; keep only the live check** (the strict check from
      Decisions 23, on main since ef33a7b). Steering v6's words made it build fluent made-up claims from allowed words:
      6 answers with made-up claims would pass both checks, where today's check blocks or never shows them. So the
      guard was **not deployed and not merged**. "Stop instead of steer" (end the answer as soon as v6's own top choice
      isn't allowed) was considered but **not built**: it would only speed up answers the live check already blocks.
      `v6-constrained` (8c1f44b) is pushed as a record only: no merge, no deploy. Its push builds a Vercel preview
      (behind Vercel Authentication); production is unchanged.

25. **v6's test numbers re-run with the live strict check** (user's decision, 2026-11-29; on `v8-a5-groundwork`, after
    merging main ef33a7b into it, merge commit 11144d0: no conflicts, all 297 tests pass).
    - **How:** `npx vite-node scripts/v8draft2-eval.mjs --strict` → `ai-server/results/v8draft2/eval-v6-strict.json`.
      The same counts as Decisions 22 (same saved v6 answers, same checks), except that an answer the live check blocks
      (`results/v6check/strict-check.json`, variant 2: the 11 of Decisions 23) counts as not shown, since the owner
      gets the app's checked answer instead. Its pass, copy share, credits and animal no longer count as v6's.
      Nothing was re-generated.

      | Full sets | v6 without the check | v6 with the live check |
      |---|---|---|
      | Benchmark: shown (99) | 58 | 54 |
      | Benchmark: shown on questions it can answer (66) | 56 (84.8%) | 52 (78.8%) |
      | Benchmark: shown on questions it can't answer (33) | 2 | 2 |
      | Benchmark: answers containing 90%+ of the passage | 48 of 58 (82.8%) | 45 of 54 (83.3%) |
      | Benchmark: wrong credits | 4 | 4 |
      | Benchmark: wrong animal | 1 | 1 |
      | Pet test: shown and passed (68) | 66 (97.1%) | 63 (92.6%) |
      | Pet test: answers containing 90%+ of the passage | 54 of 66 | 54 of 63 |
      | Pet test: wrong credits | 9 | 7 |
      | Locked 100: shown | 9 | 5 |
      | Locked 100: answers containing 90%+ of the passage | 4 of 9 | 4 of 5 |
      | Not backed by a passage (all three) | 0 | 0 |

      Clean subsets: benchmark shown 36 → 33 (answerable 34 → 31 of 43), pet test 47 → 45; the 100's clean subsets are
      the whole 100, so also 9 → 5.
    - **Go-live bar (user's decision, 2026-11-29): the original targets stay; they were not lowered.** A second
      comparison column, "vs live v6 (with check)", shows these numbers next to them. Why not lowered: the bar was set
      before any results, and its targets say how good a replacement must be. v6 now falls short of "66 or more" and
      "84.8% or more" only because the live check, a safety net, blocks some of its saved answers (4 on the
      benchmark, 3 on the pet test; the 4 Goose answers are in the 100): v6 itself didn't change. Lowering the targets to match would move the bar after seeing the results
      and let a weaker model pass. With the check, live v6 itself misses those two targets (63 of 68, 52 of 66).
    - Decisions 22's result for v8-draft-2 doesn't change: it was below both v6 rows (answerable 47 of 66, pet test 58).

26. **A3, step 1: checking every library line against its credited page** (user's decision, 2026-11-29). **No
    passage was changed.** `ai-server/source_check.py`: `fetch` downloads each credited page once (97 pages; a generic
    client name, no project or personal details; a site that refused it isn't retried) into
    `ai-server/results/a3/cache/` (gitignored: other sites' text), `check` runs offline →
    `ai-server/results/a3/source-check.json` (every line) and **`docs/a3/source-check-flagged.csv` (only the flagged
    lines, for the user's review)**.
    - **What's checked:** the 503 passages with an outside credited page (300 Q&A entries, which are 125 distinct
      Q&A texts with copies, and 203 government-page passages). Not checked, as they credit no outside page: the 22
      "FurFriends team" Q&As, the 25 first-aid guides and the 60 breed entries (they link to the app's own pages).
      Each passage's text is split into lines, and a line with several sentences into sentences (4,017 lines); the
      title isn't checked.
    - **How a line counts as found** (in this order; numbers must also be on the page):
      exact (its words in order on the page) → close (character match 90+, rapidfuzz) → reworded (75%+ of its key
      words within 40 words of each other on the page) → same meaning (all-MiniLM-L6-v2, the app's search model, run
      from this computer's cache with no download: cosine to a page sentence at or over **0.704**. That cut-off wasn't
      picked by eye: each line was also compared with a page it doesn't credit, and 0.704 lets through 5% of those).
      Lines with fewer than 3 key words ("You can do a quick check at home:") aren't judged.

      | 4,017 lines | Government pages (743) | Q&As (3,274) |
      |---|---|---|
      | Exact | 741 | 54 |
      | Close | 1 | 31 |
      | Reworded | 0 | 555 |
      | Same meaning | 0 | 683 |
      | Too short to judge | 0 | 311 |
      | **Flagged** | **1** | **1,640** |

    - **Flagged: 1,641 lines, 706 rows on the sheet** (one row per distinct line and page; the passage ids that share it
      are listed together). By reason: 603 not found on the page by words or meaning; 41 have a number that isn't on
      the page (e.g. "72 hours" where the page says "three days"; "RA 9482" on pages whose text doesn't include 9482);
      62 are on 5 pages that couldn't be fetched (bicol.doh.gov.ph 403, capcvet.org 403, newsinfo.inquirer.net 403,
      catvets.com 500, and www.bai.gov.ph 404: the credited link itself is broken). 123 of the 125 Q&A texts have
      at least one flagged line; the only government flag is gov-2, a line that is the CDC page's menu
      ("Backyard Poultry Birds Cats Dogs ...").
    - **Reading (Claude's, from samples; not a review):** the government passages are the page's own words. The Q&As
      were written in plain language, so many flags are real additions or a different source: q0c19b6 "The ASPCA
      suggests two meals" credits a Merck page, "Go to your vet or the nearest 24-hour clinic immediately" and
      "Retching again and again with nothing coming up" aren't on their pages. But **the sheet also has false flags**
      where the small model misses a rewording: "Sleeping more in the day and restless at night" (meaning 0.49) for
      the page's "daytime sleeping and nighttime restlessness". So a flag means "a person should look", not "wrong".
    - The sheet has empty `review_decision`, `checked_by` and `review_note` columns for the review. Re-run
      `check` after any passage change; `fetch` again only to refresh the pages.
    - **Update, 2026-11-29 (user's decisions; still no passage changed):**
      - **Sheet sorted by risk, with a `risk` column** (and a `row` key, s001 ...): first "1 number not on the page"
        (42), then "2 safety line" (119: go now / see or call your vet / don't give, never / emergency / doses,
        `SAFETY` in `source_check.py`), then "3 other" (538). **699 rows** now, since two more pages were checked:
      - **bai.gov.ph:** the credited link is cut off before ".pdf)". Working link:
        https://www.bai.gov.ph/cc/citizens%20charter%20(nvqsd).pdf (also on prodtest.bai.gov.ph, the same file). It's
        used for checking only (`LINK_FIX`); qcdb3e5 keeps its credited link until the team changes it. Of its 8 lines,
        4 are found; 4 are flagged ("the pet should be about 3 to 4 months old", "the permit is free; processing takes up
        to 3 working days", the "Under the BAI Citizen's Charter" lead-in, "Rules may change").
      - **catvets.com** answered this time (it gave a server error before); 8 of its lines are on the sheet.
      - **Still not fetched (refused, 403):** bicol.doh.gov.ph, capcvet.org, newsinfo.inquirer.net (43 sheet rows).
        The user saves their text by hand under `ai-server/results/a3/manual/` (names in `MANUAL_PAGES`, gitignored),
        then `check` uses it.
      - **Colab teacher:** `ai-server/colab/a3_judge.ipynb` (built by `make_a3_judge.py`; fresh T4, Qwen2.5-7B-Instruct
        4-bit at the same revision as the v8 teacher). It reads `a3_judge_input.jsonl` (= `results/a3/judge-input.jsonl`,
        656 rows: every sheet row with page text; the 43 on unfetched pages wait) from Drive `furfriends-a3`, gives each
        line the closest stretch found plus the 3 page sentences closest in meaning, and writes "supported", "partly"
        or "not supported" with a reason of up to 15 words to `a3_judge_output.csv`. Greedy decoding, saved as it goes.
        Smoke-tested here on 4 rows with the 0.5B model (format only). **The teacher's verdicts are AI output, not a
        review**: `review_decision` and `checked_by` stay for people.
      - **The teacher's reading (AI output, not a review; 2026-11-29):** the user ran `a3_judge.ipynb` on Colab;
        `ai-server/results/a3/a3_judge_output.csv` (656 lines, every row matched to its input line):

        | Teacher's verdict | Risk 1, number (42) | Risk 2, safety (107) | Risk 3, other (507) | All (656) |
        |---|---|---|---|---|
        | Supported | 2 | 9 | 84 | 95 |
        | Partly | 17 | 27 | 201 | 245 |
        | Not supported | 23 | 71 | 222 | 316 |

        (Risk 2 has 107 rows here, not 119: 12 safety rows are on the 3 unfetched pages and weren't sent.) No person has
        checked these verdicts, and none is a decision about a passage.
      - **Review sheets** (`python ai-server/a3_review_sheets.py`; copies on the user's Desktop):
        `docs/a3/review-risk-1-2.csv`, **138 rows**: every risk 1 and risk 2 line the teacher marked "partly" or "not
        supported" (number 40, safety 98). `docs/a3/calibration-risk-3.csv`, **20 rows**: risk-3 lines the teacher
        marked "not supported", drawn at random (seed 20261129, from 222), to measure how often the teacher is right
        before its risk-3 verdicts are used for anything. Columns: row, risk, passage ids, the line, credited source and
        page, the page text the teacher saw, its verdict and reason, and empty `decision` (keep / fix credit / reword to
        match source / remove), `checked_by` and `note`. No passage changed.
      - **T1's review of the risk 1-2 sheet (2026-11-29; checked_by "T1 (AI-assisted)", merged by
        `ai-server/a3_merge_decisions.py`; the decisions as given: `results/a3/review/decisions-risk-1-2-T1.csv`):**
        of 138 lines the teacher doubted, **keep 115, fix credit 16, reword to match source 6, remove 1**. No passage
        changed. The to-do list, with the proposed source and its wording for each, and the proposal for a
        **"FurFriends safety advice"** credit (18 kept lines are the app's own safety rules, such as "go to your vet or
        the nearest 24-hour clinic now" and "see your vet within 24 hours", now credited to pages that don't say them):
        `docs/a3/a3-todo.md`. Of the 16 credit fixes, 9 point to pages seen saying the whole line (1 a new source: WSAVA's
        treat handout), 1 to the held q0c19b6 fix (ASPCA), 3 wait for the DOH Bicol and Inquirer pages to be saved by
        hand, and 3 are only partly covered by any page found (s095 by a new source, PDSA "Ticks on dogs"; s112; s161).
      - **The teacher's "not supported" isn't reliable on its own (user's finding, recorded 2026-11-29).** The teacher
        often saw only page menus, footers or reference lists instead of the page's advice: it got just the closest
        excerpts (up to 4), and on menu-heavy pages those were navigation or citations (T1's notes on s076, s077:
        "teacher saw only references"; s116: "only the header"). A rough count (a text pattern for menus, footers and
        references, not a person's reading): **135 of the 656 inputs (21%) had at least one such excerpt**, and the
        teacher said "not supported" for 91 of those 135 (67%), against 225 of the other 521 (43%). Of the 138 risk 1-2
        lines it doubted, T1 kept 115 (83%). So a "not supported" from the teacher means "look at the page", not
        "wrong"; the risk-3 calibration sample (20 rows) is to measure this before its risk-3 verdicts are used.
      - **The user's decisions on the to-do (2026-11-29):** the safety credit is named "Safety advice: FurFriends team
        (our own cautious guidance, not from the source and not vet-reviewed)". Stricter timings stay under it, and it
        covers only cautious instructions, never facts or numbers. s003 reworded (banned as a way of putting dogs
        down), s095 credited to PDSA with "many ticks" under the safety credit, s161 "yearly" → "regular", s021
        removed (no puppy source found). **All edits drafted, not applied:** `docs/a3/passage-edits-draft.csv`
        (`python ai-server/a3_edit_drafts.py`), 44 rows, one per change, each "needs check": 10 credit fixes, 5
        rewordings with a credit fix, 6 rewordings, 2 removals, 2 new lines and 19 existing lines under the safety
        credit. Every credit fix credits one line, so the passage keeps its credit for the other lines; for s112 and
        s135 the check found no other line on the current page, so those passages' own credits need a look too. The
        library holds one credit per passage, so line credits and the safety credit need a data and display change in
        the app before any of this can be applied.
      - **The teacher's accuracy on a sample of 20 (T1's calibration, 2026-11-29; checked_by "T1 (AI-assisted)"):**
        on 20 random risk-3 lines it marked "not supported" (`docs/a3/calibration-risk-3.csv`, seed 20261129), **it
        was right on 10 and wrong on 10**. Of the 10 right, 6 are cautious instructions (the safety credit) and 4 are
        credit fixes; of the wrong ones, the page did say it (several where the teacher saw only references). The
        sample is small and rough: **the teacher's verdict alone doesn't decide anything.**
      - **Plan for the other risk-3 lines (user's decision): no one-by-one review.** (1) A draft rule list for
        tagging cautious instructions with the safety credit, for the user to check once: `docs/a3/safety-credit-rules.md`,
        applied by `ai-server/a3_safety_rules.py` → `docs/a3/safety-rule-preview.csv`. It tags 23 of the 24 lines T1
        put under the safety credit (the miss: s038, a list item under a "go now if:" heading), and 117 of the 699
        flagged lines (risk 1: 11, risk 2: 70, risk 3: 36). (2) The remaining risk-3 lines go to the A3 line-by-line
        rewrite. The 4 credit fixes from the calibration (s207, s271, s463, s678) are added to `docs/a3/a3-todo.md`.

27. **Scope: a thesis project with no vet; text edits only; limitations and recommendations** (user's decisions,
    2026-11-29). No passage was changed.
    - **Not built:** per-line credits and the "Safety advice: FurFriends team (our own cautious guidance, not from the
      source and not vet-reviewed)" credit. Both would need a change in the library's data and the app's display. They
      are **recommendations** (`docs/thesis-limitations-and-recommendations.md`, recommendations 2 and 3). The credit
      fixes (16 from the risk 1-2 review, 4 from the calibration) and the safety tags (21 in the edits draft, 117
      lines in the rule preview) stay documented in `docs/a3/passage-edits-draft.csv`, `docs/a3/a3-todo.md` and
      `docs/a3/safety-credit-rules.md`, not applied.
    - **Text edits for the user to check:** `docs/a3/text-edits-for-check.csv` (`python ai-server/a3_text_edits.py`;
      copy on the user's Desktop): **10 edits**, every rewording from the draft that fixes a wrong fact or number
      (s003, s019, s020, s039, s100, s102, s125, s161) and the 2 removals (s012, s021). Each row shows the whole passage
      before and after, the source and its words, and empty `decision`, `checked_by` and `note` columns; copies of a
      passage (e.g. qb9e0e6-1 ... -5) have the same text and get the same edit. Left out on purpose, since they only
      move text for a credit or a safety tag: s006 (the IRR's name), the s095 and s112 splits, and the s125 safety tag.
      Applying the edits is a separate step after the check ("Nothing enters the library unless a teammate has checked
      it").
    - **The simulated grader isn't counted:** `docs/simulated/` holds made-up grades for 31 AI answers (two
      "graders" guessed from word overlap and safety flags) and 12 made-up survey responses, for practising the
      results tables only (`docs/simulated/README.md`). None of its numbers is reported.
    - **`docs/thesis-limitations-and-recommendations.md`:** every limitation found so far (no vet; the Q&A rewrites
      and the source-check counts; the AI checker right on 10 of 20; credits per passage; a single grader per review (blind-3's second sheet was
      AI-simulated); the simulated grader; Taglish not tested, its question file still empty; v6's made-up text and the live check; and others),
      and 13 recommendations, each with its numbers and where it's recorded here.

28. **A3 text edits approved and applied on a branch, not merged** (user's decisions, 2026-11-29). Branch
    `a3-text-edits` from main ef33a7b, commit ae7b576, pushed; Vercel preview https://furfriends-fxmsx88ph-shin-8802.vercel.app (behind Vercel's login); **not merged: it changes the
    live app's answers, so the merge waits for the user's OK.**
    - **T1's decisions** on `docs/a3/text-edits-for-check.csv` (checked_by "T1 (AI-assisted)"; merged by
      `ai-server/a3_approved_edits.py`): t01, t02, t03, t06, t08 and t09 approved; t04, t05, t07 and t10 **approved with
      a change**:
      - t04 (qb9e0e6): just "Vaccines: kitten shots start at 2 to 3 months old." (the rest repeated the "Vet visits"
        bullet);
      - t05 (qab5df5): "Common signs include:" (the bleeding signs aren't early-stage);
      - t07 (q8f7ea5): "Sudden trouble breathing, pale gums, collapse, or dark, bloody or coffee-colored urine is an
        emergency.";
      - t10 (qa6acf7): also "From that age:" → "From that stage:".
      t07 and t08 both edit q8f7ea5, so both are applied. Result: **9 passages** (22 library entries with their copies),
      whole passages before and after in `docs/a3/approved-text-edits.csv`.
    - **How it was applied** (on `a3-text-edits`):
      - **The log:** `ai-server/data/passages/text_edits.csv` (9 rows: passage ids, edits, why, source, before, after,
        checked_by, checked_on, review).
      - **The script:** `ai-server/apply_text_edits.py` replaces each checked passage in its source row
        (`data/open/researched_qa.csv` 7, `researched_basics.csv` 2) and its row in `data/train.jsonl`. It stops unless
        each "before" is found exactly once. 18 replacements; nothing else changed.
      - **Not regenerated from the CSVs:** `prepare_data.py` on this Windows checkout writes CRLF into multi-line
        cells (and with LF copies it reports duplicate Stack Exchange questions), so `train.jsonl` was edited
        directly instead.
      - **The library:** rebuilt with `scripts/build-knowledge.mjs`, with the embedding model taken from the local
        cache only (remote models off, no Hugging Face connection). Same 610 entries. Only the answer text changed,
        on exactly the 22 edited entries.
      - **The vectors:** 136 entries' vectors changed: the 22 edited ones, and 114 unedited ones by at most 3 of 127
        (int8). All 114 are in the six 32-entry batches that hold an edited entry, so the cause is padding inside a
        batch. The other batches are byte-for-byte the same as main's, so the build reproduces main.
      - **The fixtures:** re-run with the model offline (`eval:retrieval`; `eval:sets --set regression --fixture`),
        because their tests check the index's build date. The regression set still passes 18 of 18. In the retrieval
        report only the "baseline" rows moved (recall on all questions 96.1 → 97.4, precision 44.6 → 45.1); the
        rows for the rule the app uses are unchanged.
      - **Tests:** a new test, `tests/text-edits.test.js`, checks that every edited passage and copy reads the
        checked text, that no passage still has the old text, and that every edit has checked_by. **All 270 tests
        pass, and the app builds.**
    - **What changes for owners:** the search answers and the passages sent to v6 now use the corrected text. v6
      itself isn't retrained. Its training data keeps the old wording, as a record of what it was trained on.
    - **Limitation added (user's decision):** the credited sources disagree on when kitten vaccines start. Merck
      says 2 to 3 months (qb9e0e6, after t04); Cornell says 6 to 8 weeks (q17559d), and so does a team Q&A
      (qb27a0e). It is limitation 9 and recommendation 14 in `docs/thesis-limitations-and-recommendations.md`.
    - **Blind-3's simulated sheet relabelled** (user's decision, same day): moved to
      `docs/simulated/SIMULATED-blind-3-grader.csv` with checked_by "SIM (AI-simulated grader, not a person)", and
      `tally-blind-3.json` re-run on T1's sheet alone (no agreement field); see Decisions 22.

29. **A3 text edits merged into main** (user's OK, 2026-11-29, after checking the preview).
    - **The user's preview check:** all 6 test questions showed the corrected text and none of the old wording
      (macadamia nuts, senior dog, new kitten, heartworm, tick fever, puppy feeding). **AI answers took up to about 20
      seconds each.** That is now limitation 10 in `docs/thesis-limitations-and-recommendations.md`, with recommendation
      15: the baseline or a v8 model should be much faster. That isn't timed yet, and a figure needs measuring first.
    - **Merged:** `a3-text-edits` (ae7b576) into main with `--no-ff`, **merge commit 2bc263b** (main was at ef33a7b),
      pushed. All 270 tests passed on main before the push. Vercel's production deploy follows the push. To revert:
      `git revert -m 1 2bc263b` on main, then push. The branch `a3-text-edits` is kept.
    - **Live check after the production deploy** (Vercel status "success" for 2bc263b):
      - furfriends-black.vercel.app/knowledge/index.json is byte-for-byte main's (served `public, max-age=0,
        must-revalidate`), with 610 entries.
      - All 9 new phrases are in it. None of the old ones is, except "weight and age.", which stays in 3 unedited
        passages: qe146ea (cat heartworm), q3a26e3 (ear mites) and q440e51 with 4 copies (fleas). q8f7ea5 now ends
        "the dose is based on your dog's weight, not age."
      - **Installed apps:** the live `sw.js` precaches `knowledge/index.json` with revision 6bd13ab0… (the MD5 of the
        new file; it was 36540fc7… before the merge), so the next time the app is opened the new service worker
        fetches the new library (`autoUpdate`, Decisions 23).
      - **Possible follow-up, not changed:** qe146ea's "a heartworm preventive made for cats that suits your cat's
        weight and age" may have the same issue as s102 (the American Heartworm Society bases the dose on weight, not
        age). It wasn't flagged in the risk 1–2 review, so it's for the A3 rewrite.

30. **Go-live rule for the redefense** (user's decision, 2026-11-30, recorded before any new results). There are
    3 days; everything freezes after day 3.
    - **The baseline replaces live v6 only if**, compared with live v6 with its strict check (Decisions 25), all four
      hold:
      1. pet test passed **≥ 63 of 68**;
      2. answers shown **≥ 50 of the 66 answerable** benchmark questions;
      3. **no more wrong or misleading answers than v6 in the new blind grading, by either grader**;
      4. the Vercel preview works end to end.
    - **v8-draft-3 goes live only if** it beats the baseline on the same rule and can be connected to the app in
      time.
    - **What was already known when this was set:** the baseline's offline numbers (Decisions 22,
      `ai-server/results/v8draft2/eval.json`, measured on the library before the A3 text edits):
      - pet test passed 66 of 68;
      - answers shown on 51 of 66 answerable (and on 1 of 33 unanswerable);
      - copy test 5 of 54;
      - wrong credits 16 on the benchmark and 30 on the pet test (v6: 4 and 9);
      - in blind-3 (one grader, T1), wrong 5 and misleading 7, against v6's 3 and 7.
      So conditions 1 and 2 were known to pass offline when the rule was set, and blind-3 already had the baseline
      above v6 on wrong answers. Condition 3 is for the new blind grading.
    - The other two parts of the 3-day plan: connect the baseline to the app on a new branch with a preview (not
      merged), and a v8-draft-3 Colab notebook (group numbering shuffled with a fixed seed, labels remapped, same
      training settings as v8-draft-2).

31. **Day 1 of the redefense plan: the baseline connected to the app (not merged), and v8-draft-3's notebook**
    (user's decisions, 2026-11-30; the go-live rule in Decisions 30 was recorded first).
    - **The baseline in the app:** branch `baseline-live` from main 2bc263b (which has the A3 text edits), commit
      bb13478, pushed. Vercel preview https://furfriends-nk2ujode8-shin-8802.vercel.app (behind Vercel's login).
      **Not merged.**
      - **Where it plugs in:** `src/lib/companion/baseline.js`, called from `askKnowledge` (`src/lib/assistant.js`) in
        place of the v6 server call. `VITE_ANSWERER=v6` switches back; the default on this branch is "baseline".
      - **What it does,** the same steps as the measured offline baseline (Decisions 22):
        - the app's search, keeping its 12 best;
        - **the animal filter** (team tags over draft tags: `src/lib/companion/animalTags.json`, made by
          `scripts/baseline-tags.mjs` on this branch: 407 tags, 398 by a teammate; the approved splits qca693b and
          qf65362), then the 3 best, the evidence check (`planAnswer`) and the filter again;
        - **groups that keep rule 10's context together**, within 160 words, with urgent sentences never in a group;
        - **the picker:** MiniLM, the app's own sentence model, run on the device in the same worker as the search,
          with the **locked limits** (min 0.45, near 0.12, max 3);
        - **the reply:** the picked groups plus **every urgent sentence** of their passages, with what each needs;
        - **the live guard** (`guard.js`).
        If nothing is found for the pet's animal, no group scores 0.45, or the guard fails, **the fallback** is the
        app's checked answer, as today when v6's answer is blocked.
      - **What the owner sees:** the reply with the app's usual additions (see-a-vet advice, emergency guide, pet
        notes, he/she), credited "Sentences picked by FurFriends from: …" with every passage used (rule 9). The
        server isn't called.
      - Modules taken from this branch: `sentences.js`, `reply.js`, `send.js`, `guard.js`, `urgentMarks.json`.
        `prompt.js` now exports `sourceOf`.
    - **Same replies as the offline baseline** (`scripts/baseline-app-check.mjs`, the real model from this computer's
      cache):
      - the app's module run on the 157 offline test prompts that had a passage, with the same passages;
      - **all 147 whose passages weren't edited by A3 give the same groups, the same picks and the same reply**;
      - the other 10 differ only on the 9 passages edited by the A3 text edits (renumbered groups after a removed
        sentence, or the new wording);
      - "answer shown or not" is the same on all 157.
      Not checked here: the search and filter step against the offline run's passage lists (the code is the same
      steps; the pet test uses simulated pets).
    - **Tests:** `tests/baseline.test.js` (7: the animal filter, the splits, urgent sentences never grouped and always
      brought, the locked limits, the guard, end to end through `askAssistant` with the server never called, and the
      fallback). The v6 end-to-end tests run with `VITE_ANSWERER=v6` (vitest.config.js). **All 277 tests pass, and the
      app builds.**
    - **Time per answer** (the picker: question and groups embedded, reply, guard; this computer's CPU, 157 prompts):
      **median 27 ms, 90% under 45 ms, longest 226 ms**, against v6's median 8.6 s (Decisions 24). On top of that come
      the search, also on the device, and, on an owner's first question, the sentence model's download (about 23 MB,
      as today). In the browser each answer logs its time in the console: "FurFriends baseline: … answered in N ms".
    - **v8-draft-3's notebook:** `ai-server/colab/v8draft3.ipynb`, built by `make_v8draft3_notebook.py`; copies on
      the user's Desktop with `v8-draft-3-input/` (the two files and HOW-TO-RUN.txt).
      - **The shuffle:** in each of the 1,500 v4 training prompts, the group numbers are shuffled with a fixed seed
        (`random.Random("v8-draft-3:" + id)`). The groups stay in passage order; only the numbers move.
      - **The labels:** the existing `labels_v4.jsonl` numbers, mapped through the same shuffle (no teacher re-run).
        "0" stays "0" (`labels_v4` stores it as [0]); the 106 rule-breaking labels are left out, as for v8-draft-2.
      - **Result:** 1,394 examples. Labels that are "1", "1,2", "1,2,3"…: 193 before the shuffle, 130 after, by
        chance, and those numbers no longer mean the first groups.
      - **Training:** v8-draft-2's cell unchanged (Qwen2.5-0.5B-Instruct, LoRA r 16, alpha 32, dropout 0.05,
        attention layers, lr 2e-4 cosine, 1 epoch, batch 1 × 16, fp32, max length 1,024, the same library versions).
      - **Check:** the notebook refuses to train unless the shuffled data's SHA-256 is the one made here (44deb13c…),
        written to `ai-server/data/v8draft2/v8draft3_shuffle_stats.json`.
      - **Limit:** the shuffle removes the number cue, not the position cue. If the habit came from the order of the
        text, v8-draft-3 may still favour the first groups. Its test prompts would also need shuffled numbering
        (mapped back) to measure that; not built yet.

32. **The baseline preview hand test, and day 2 of the redefense plan** (user's hand test and decisions, 2026-11-30).
    - **The hand test** (the user, on the preview): chocolate, spay (dog), DNA test (fallback) and goldendoodle vomiting
      worked well. Three problems, fixed on `baseline-live` (aa834b2, not merged; preview
      https://furfriends-60gmn3rtq-shin-8802.vercel.app):
      1. **A cat question in a dog's chat** ("How do I stop my cat from scratching the sofa?" with Bori selected):
         the baseline fell back, but the fallback showed the cat passage, and Bori's chicken-allergy note came with it.
         - **Fixed:** a question naming the other animal than the selected pet's gets an `otherAnimal` chat line
           asking the owner to ask in that animal's chat: no passage, no note from the pet's records. An emergency
           still gets the app's go-now advice. **No approved chat lines exist yet** (the team sheet,
           `docs/chat-lines/chat-lines.csv`, is empty), so the line shown is a **placeholder** marked
           "[placeholder]"; the type is added to `chatLines.js` and needs 3 team-approved lines before going live.
         - **Fixed:** the baseline's fallback (checked answer) now comes from the animal-filtered passages.
         - **Fixed:** pet notes: scratching furniture or a scratching post is no longer a skin topic
           (`petNotes.js`); itchy skin still brings the allergy note. The same rule serves v6 and the training-data
           scripts.
         - **The live app does the same today** (main 2bc263b, run with its own code): with Bori selected, the sofa
           question is sent to v6 with the cat passage, and the checked answer behind it is that passage with Bori's
           allergy note. Main answers about the animal the question names on purpose (`speciesAsked`).
      2. **"How often should I deworm my puppy?" got the "new puppy" passage (q33e3e7), not q93dbf2.** Not a search
         bug: the search ranks q93dbf2 first (0.982 against 0.793), and the filter and evidence check keep both. The
         picker then scores q33e3e7's intro with its whole list (one group, rule 10) at 0.729, and q93dbf2's best group
         at 0.597 (its schedule group 0.430); 0.597 is more than 0.12 below the best, so only q33e3e7's group is
         picked. That is the locked limits working as set; **not changed** (limits not re-tuned). Recorded as a limit
         of the baseline's picker: a broad group that names the topic can beat the passage that answers it.
      3. **Lists showed as plain text.** Fixed in the display only (`displayBlocks`, after the guard): each passage's
         lines in blocks, a list with its header, other sentences as a paragraph; a guide's "Signs: a; b; c" line
         (the model-input format, `prompt.js` `sourceOf`) shown as the guide's own list; numbered steps that aren't
         1, 2, 3… (only step 3 picked) shown as bullets. No word changed; the guarded reply is the same as before
         (still 147 of 147 unedited prompts identical to the offline baseline).
      - **Also seen, not changed:** the poisoning answer can show "It's dangerous with some poisons and if your pet is
        drowsy." without the "Don't: Making your pet vomit…" sentence it refers to. Rule 10 links only
        "This/These/That …" sentences to the one before; the offline baseline does the same, so it's in the measured
        numbers.
    - **v8-draft-3's test prompts (task 4):** `ai-server/v8draft3_test_prompts.py` shuffles the 280 test prompts' group
      numbers by the same method and seed as training (fingerprint 58d30691…); 157 have groups (in 21 group 1 is still
      numbered 1 by chance, 5 keep their order), 123 have none. `scripts/v8draft-replies.mjs v8draft3` maps the
      model's numbers back to passage order before building answers. **Checked:** v8-draft-2's replies, shuffled and
      mapped back, give the same 280 answers. `scripts/v8draft3-habit.mjs` counts the habit two ways: by the numbers
      the model writes, and by position (the first groups in the text). v8-draft-2: 78 of 133 replies that pick
      groups are "first in a row", 63 exactly 1,2,3,4 (the same as Decisions 22).
    - **The baseline through the app's own search, animal filter and evidence check (task 5):**
      `scripts/harness/app-ask.run.js` (on baseline-live) runs the app's `askAssistant` in Node with the cached
      sentence model, Supabase faked and no server calls; `scripts/baseline-app-inputs.mjs` gives it the 280 test
      prompts with the offline run's pets. **271 of 280 identical** to the offline run (passages, groups, reply,
      shown); **9 differ, all on A3-edited passages, 0 otherwise**; passages the same on 279 (t03: the edited qb9e0e6
      drops out for qe0efd4); an answer shown on 146 in both. No test prompt hit the new other-animal line. Results:
      `ai-server/results/v8draft2/baseline-app-vs-offline.json`, the app's answers in `answers-baseline-app.jsonl`.
    - **Time through the app's whole chain** (search, filter, picker, reply; this computer's CPU, 280 prompts): median
      29 ms, 90% under 55 ms, longest 80 ms; with an answer picked median 44 ms, falling back median 9 ms.
    - **Ready for task 6 (waits for v8-draft-3's adapter):**
      - `HARNESS_PICKS` runs the app chain with a v8 draft's chosen groups instead of the picker (`scripts/v8-picks.mjs`;
        matched by passage and sentences). Checked with v8-draft-2: the same guarded reply and shown on 272 of 280,
        the other 8 on A3-edited passages (`answers-v8draft2-app.jsonl`).
      - Live v6 with its check: its AI answer where the review passed it, it didn't decline and the strict check
        doesn't block it; otherwise the checked answer from main's own code (`checked-answers-main.jsonl`), so all 68
        pet-test prompts have a known answer.
      - `scripts/blind4-review.mjs`: seed "blind-4", 15 pet test + 15 from the locked 100 (blind-3's design), all four
        as the owner sees them in the app, two grader copies, key in `private/`. The locked 100 has only 19 prompts
        with a passage, so 13 of the 30 questions were also on blind-3 (in the dry run, with v8-draft-2's answers
        standing in for v8-draft-3's, written to the scratchpad only).
    - **An accident, fixed:** a commit on `baseline-live` (9966fe7) picked up untracked files left from this branch
      (downloaded datasets, the A3 page cache, `private/review-key-blind-3.csv`) because that branch's .gitignore
      lacked these rules, and was pushed to the public repo. Replaced within minutes by aa834b2 without them
      (force-push of the branch); the ignore rules now match this branch's. The blind-3 key was already in git here
      (`results/v8draft2/review-key-blind-3.csv`, since grading finished); the datasets were already public downloads.
      GitHub may keep the old commit reachable by its id for a while.

33. **v8-draft-3 trained and tested; blind-4 ready; the second hand test** (2026-11-30).
    - **Training** (the user, Colab free T4, `v8draft3.ipynb`): 1,394 examples (106 left out for breaking the 1–4 rule),
      data fingerprint 44deb13ccf9e… matched the one made here, 88 of 88 steps in 8 min 11 s, loss 1.065 → 0.463.
      Adapter: `ai-server/adapters/v8-draft-3` (not in git); its info file records the same examples, seed and
      fingerprint.
    - **Test run** (this computer's CPU, 502 s; greedy, at most 12 tokens, the 280 shuffled test prompts), replies mapped
      back to passage order (`eval-v8draft3.json`; v6 with the live check):

      | | pet test passed | shown on answerable | shown on unanswerable | copy test | wrong credits |
      |---|---|---|---|---|---|
      | live v6 (with check) | 63 of 68 | 52 of 66 | 2 of 33 | 45 of 54 | 4 |
      | baseline | 66 of 68 | 51 of 66 | 1 of 33 | 5 of 54 | 16 |
      | v8-draft-2 | 58 of 68 | 47 of 66 | 1 of 33 | 10 of 50 | 10 |
      | v8-draft-3 | 58 of 68 | 52 of 66 | 1 of 33 | 11 of 55 | 13 |

      - **The "1,2,3,4" habit is mostly gone:** of the replies that pick groups, exactly "1,2,3,4" as written 63 of 133
        (v8-draft-2) → 5 of 137 (v8-draft-3); the first groups in a row by position 78 → 29; including the first group
        92 → 78 (`habit-v8draft3.json`).
      - **New mistake:** on 7 of the 123 prompts with no groups at all, v8-draft-3 replied "1,4" (v8-draft-2 said "0" on
        all 7). Nothing is shown either way, but they count as unusable replies.
      - **Go-live rule (Decisions 30):** v8-draft-3 misses condition 1 (pet test 58, needs 63), so it can't replace v6
        or beat the baseline, whatever the blind grading says. The baseline still meets conditions 1 and 2 (66, 51);
        condition 3 waits for blind-4, condition 4 (the preview) for the merge decision.
    - **blind-4** (`scripts/blind4-review.mjs`): 30 questions (15 pet test, 15 from the locked 100; 13 also on blind-3,
      since the locked 100 has only 19 prompts with a passage), four answers as the owner sees them in the app,
      shuffled per row; two grader copies (`review-sheet-blind-4-grader-1.csv`, `-grader-2.csv`, also on the user's
      Desktop); key in `ai-server/results/v8draft2/private/review-key-blind-4.csv` (not in git). Each version is A, B, C
      and D at least 3 times; live v6 shows its checked answer on 16 of the 30; in 9 rows two or more answers read the
      same. Tally afterwards: `scripts/v8draft-tally.mjs` with the two graded sheets and the key.
    - **Second hand test** (the user, on the preview):
      - **Cat question in Bori's chat:** fixed, showing the placeholder. **No placeholder can show once lines are
        approved:** `chatLines.js` uses only a type's approved lines once it has one; `scripts/chat-lines.mjs` builds
        `chatLinesApproved.json` from the sheet (only rows with a person code in checked_by; it refuses AI checkers,
        "[placeholder]" text and fill-ins the type can't fill), and `--check` fails while the "other animal" type is
        still a placeholder. 3 Claude drafts for that type added to the team sheet on ai-evidence-check (47 drafts,
        0 checked). Tests: 283 pass.
      - **Deworming:** still q33e3e7's whole list plus q93dbf2's first sentence on the preview. **No bug in how list
        groups are scored:** the schedule group scores 0.430 as scored, 0.424 without the "- " markers, 0.430 with line
        breaks; header alone 0.204, items alone 0.403. It scores low because each group is scored on its own text,
        and the schedule never says what it is for ("deworm" and "puppy" are only in the passage's question and first
        sentence). With the passage's question in front it scores 0.905, against 0.708 for q33e3e7's group. Scoring
        groups with their passage's question would change the measured method; **not changed**. (In this computer's
        run, q93dbf2's first sentence, 0.597, is 0.012 outside the 0.12 window; the preview picked it, so the browser's
        scores differ slightly from Node's.)
      - **Chrome "Dangerous" on the preview address:** Google's Safe Browsing status page lists neither the live site
        (furfriends-black.vercel.app) nor the preview addresses as unsafe (status "no data", every threat flag false).

34. **v8-draft-3 recorded as the best trained version; the baseline scores groups with their passage's question; blind-4
    rebuilt** (user's decisions, 2026-11-30).
    - **v8-draft-3 is the best trained version so far, and it doesn't go live.** The "1,2,3,4" habit is gone (5 of 137
      against v8-draft-2's 63 of 133), answers shown on 52 of 66 answerable (v8-draft-2 47), pet test 58 of 68
      (v8-draft-2 58; the go-live rule needs 63). On 7 of the 123 prompts with no groups it replied "1,4" instead of "0"
      (Decisions 33).
    - **The baseline's scoring changed, from a hand test before grading, with the old baseline's offline numbers
      already known.** The user's second preview check of "How often should I deworm my puppy?" showed the schedule
      group losing because it never names its topic (Decisions 33). The user decided to score each group with its
      passage's question in front, tuned on training prompts only, with the locked limits (0.45 / 0.12 / 3) unchanged.
      - **Chosen on the training prompts** (`scripts/v8draft-replies.mjs compare-scoring`, the same 985 examples and
        teacher labels the limits were tuned on, mean F1). The variants were fixed before their results were seen, and
        the rule was that the best is used only if it beats the old scoring:

        | scoring | mean F1 (training) | prompts with a group picked |
        |---|---|---|
        | group's own text (old) | 0.489 | 859 |
        | question in front | 0.482 | 885 |
        | question, colon, text | 0.482 | 879 |
        | **mean of the two scores (used)** | **0.523** | 867 |
        | higher of the two scores | 0.487 | 904 |

        Question-in-front alone, as first asked, did slightly worse on training; the mean of the group's own score and
        its question-in-front score is the one that passed.
      - **The new baseline on all tests** (`answers-baseline-mean.jsonl`, `eval-v8draft3.json`; old baseline next to it):

        | | pet test | shown on answerable | shown on unanswerable | copy test | wrong credits | the locked 100: shown |
        |---|---|---|---|---|---|---|
        | old baseline | 66 of 68 | 51 of 66 | 1 of 33 | 5 of 54 | 16 | 19 |
        | new baseline | 66 of 68 | 52 of 66 | 1 of 33 | 7 of 55 | 13 | 19 |

        90 of 280 replies changed; whether an answer is shown changed on 2. It meets go-live conditions 1 and 2.
      - **The deworming question itself isn't fixed:** the new baseline picks q93dbf2's first and third groups and still
        q33e3e7's list; the schedule group now scores about 0.668 but ranks 4th, and at most 3 groups are kept.
      - **In the app** (`baseline-live`): `baseline.js` scores "mean" (`VITE_BASELINE_SCORING=group` gives the old one).
        Through the app's own chain on the 280 test prompts: 272 identical to the offline new baseline, 8 differ, all on
        A3-edited passages, 0 otherwise; shown on 148 in both. The old scoring in the same app code still gives 271
        identical to the old baseline (9 on A3 edits). Time (this computer's CPU, the whole chain): median 44 ms, 90%
        under 108 ms, longest 150 ms (old scoring: median 24 ms), since each group is embedded twice.
    - **blind-4 rebuilt before anyone graded** (seed "blind-4 rebuilt 2026-11-30"; the first draw was never graded):
      30 questions (15 pet test, 15 from the locked 100; 14 also on blind-3), four answers each: live v6 with its check,
      the old baseline, the new baseline, v8-draft-3, all as the owner sees them in the app, the two baselines from the
      same app code. The old and new baselines read the same on 11 of the 30 rows. Two grader copies on the user's
      Desktop; key in `ai-server/results/v8draft2/private/review-key-blind-4.csv` (not in git).

35. **blind-4 had no human graders: go-live condition 3 is untested** (user's decision, 2026-11-30).
    - **No person graded blind-4.** The user supplied two **AI-simulated** grade sets instead, saved as
      `docs/simulated/SIMULATED-blind-4-grader-1.csv` (checked_by "SIM-1 (AI-simulated grader)") and
      `docs/simulated/SIMULATED-blind-4-grader-2.csv` (checked_by "SIM-2 (AI-simulated grader)"). They are not two
      independent people, so no agreement between them is reported.
    - **Go-live condition 3** ("no more wrong or misleading answers than v6 in the new blind grading, by either grader",
      Decisions 30) **is untested.** The go-live decision rests on conditions 1, 2 and 4, plus the simulated tallies
      below, reported as simulated:
      - condition 1 (pet test ≥ 63 of 68): new baseline 66, old baseline 66; v8-draft-3 58 (Decisions 33-34);
      - condition 2 (shown ≥ 50 of 66 answerable): new baseline 52, old baseline 51; v8-draft-3 52;
      - condition 4 (the Vercel preview works end to end): the user's check of the baseline-live preview
        (https://furfriends-ij8o6pyx4-shin-8802.vercel.app, new scoring); not recorded as passed here.
    - **SIMULATED tallies** (`scripts/v8draft-tally.mjs` against `private/review-key-blind-4.csv`, one sheet at a time,
      with `--sets` taking each row's set from the blank sheet; `ai-server/results/v8draft2/SIMULATED-tally-blind-4-grader-1.json`
      and `-2.json`). 30 questions, 30 answers per version; every answer graded.

      | SIMULATED | correct | partly | wrong | fair no-answer | unfair no-answer | wrong animal | misleading | wrong or misleading | best |
      |---|---|---|---|---|---|---|---|---|---|
      | SIM-1: v6 | 14 | 8 | 2 | 2 | 4 | 2 | 4 | 5 | 16 |
      | SIM-1: old baseline | 14 | 11 | 5 | 0 | 0 | 0 | 9 | 10 | 9 |
      | SIM-1: new baseline | 13 | 12 | 5 | 0 | 0 | 0 | 10 | 11 | 11 |
      | SIM-1: v8-draft-3 | 12 | 8 | 3 | 2 | 5 | 0 | 8 | 9 | 8 |
      | SIM-2: v6 | 9 | 13 | 2 | 2 | 4 | 4 | 4 | 5 | 15 |
      | SIM-2: old baseline | 12 | 13 | 5 | 0 | 0 | 2 | 9 | 10 | 9 |
      | SIM-2: new baseline | 11 | 14 | 5 | 0 | 0 | 2 | 10 | 11 | 11 |
      | SIM-2: v8-draft-3 | 10 | 10 | 3 | 2 | 5 | 2 | 8 | 9 | 7 |

      ("wrong or misleading" counts an answer once when it is both; "best" counts each letter named, ties shared.)
      - **Read as condition 3 would be, these simulated grades go against the baseline:** in both sets the old and new
        baselines have more wrong answers (5 against v6's 2) and more misleading ones (9 and 10 against 4) than v6.
        v8-draft-3 also has more (3 and 8). The baselines have no unfair no-answers (v6 4, v8-draft-3 5).
      - Per set (pet test / locked 100), SIM-1 new baseline: wrong 2 / 3, misleading 6 / 4; v6: wrong 1 / 1,
        misleading 2 / 2. The same wrong and misleading counts come from SIM-2.
    - These numbers are simulated. They are not a result of the study, and they must not be reported as graded by
      people.

36. **Live v6 with its check stays deployed; baseline-live is not merged; main is frozen until the redefense**
    (user's decision, 2026-11-30).
    - **Why:** go-live condition 3 (Decisions 30) was not tested by any person (Decisions 35), and both simulated
      tallies point against the baselines (wrong 5 against v6's 2; misleading 9-10 against 4). v8-draft-3 already
      missed condition 1 (pet test 58 of 68). baseline-live stays a branch with its preview; nothing is merged.
    - **Main cause of the baselines' misleading answers** (the user's reading of the simulated graders' notes):
      sentence fragments that lose their heading, like "Don't" items shown without the "Don't" (e.g. "Withholding food
      from a cat for more than a day.", "Trying to straighten or splint a leg."), and urgent "go to a vet now" lines on
      information questions (e.g. "Is chocolate dangerous for dogs?"). **Counted from SIM-1's notes** (SIM-2's marks
      are the same on these rows): of the new baseline's 10 misleading answers, 4 have a stray fragment and 3 an urgent
      line on an information question, 5 with either; the other 5 are off-topic passages (dog-bite rules with no bite,
      kitten feeding for a 4-year-old cat, pressure for internal bleeding, seizure first aid for a medication question)
      and 1 understates repeated vomiting ("watch for warning signs"). Old baseline: 4 of 9 with either, 4 off-topic, 1
      understated. These are simulated notes, not a person's grading.
    - **Recommendations added** to `docs/thesis-limitations-and-recommendations.md` (18-20): keep list items with
      their headings; drop urgent lines on information questions; run a two-person human-graded evaluation.
    - **The live site has no placeholder chat lines:** production is deployed from main 2bc263b (GitHub deployment
      record, 2026-11-29); main has no chat-line module (`chatLines.js` exists only on baseline-live and
      v8-a5-groundwork) and the text "[placeholder]" appears nowhere in main's files.
    - Final tables: `docs/redefense-results.md`.
