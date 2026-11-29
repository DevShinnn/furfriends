# Team tasks for the v8 AI work

The v8 plan (`docs/ai-v8-plan.md`) can't go further until six pieces of team work are done. Code can't do any of
them, because each needs a person to read and decide. This page says what each task is, which file to fill in, how to
do it, and what it unblocks.

| # | Task | File | Done when | Unblocks |
|---|---|---|---|---|
| 1 | Tag every passage by animal | `docs/animal-tags/animal-tags.csv` | All 397 passages have a tag and a name | Most of what follows. **Do this first** |
| 2 | Check the passage changes (10 splits, 1 moved sentence) | `docs/animal-tags/animal-tags.csv` (top 10 rows) and `ai-server/data/passages/passage_changes.csv` | All 11 have a decision and a name | The split passages enter the library; the urgent line reaches the live AI |
| 3 | Confirm the 100 test questions | `ai-server/data/a2/test_screen.csv` | Every mark is confirmed | The new test can be locked and used in A6 |
| 4 | Get 20–30 Taglish questions written by people **outside** the team | `ai-server/data/a2/taglish_test.csv` | 20–30 rows, then locked | The Taglish row of the go-live bar |
| 5 | Write the chat lines (step A4) | `docs/chat-lines/chat-lines.csv` | At least 3 checked lines per type (11 types) | Replacing the placeholder lines; training (phase B) |
| 6 | Confirm which sentences are urgent | `docs/urgent-lines/urgent-lines.csv` | All 160 rows have yes/no and a name | Urgent lines that are really urgent, in every reply |

So far (2026-11-28): 392 of 397 passages tagged (all but the 5 mixed originals) and 6 of 10 splits approved, 1 of 11 changes checked (q4e6b63), **all 100 test
marks confirmed and the test locked**, 0 Taglish questions, 44 chat lines drafted by Claude (0 checked), 0 of 160
urgent sentences confirmed. Tasks 1–3 block the A2 checkpoint; 4–6 can come later.

**Blind review blind-3 (2026-11-28): planned as two graders, separately; graded by one (T1).** Two people from the group each grade
`ai-server/results/v8draft2/review-sheet-blind-3-grader-1.csv` or `-grader-2.csv` (30 questions, four answers A to D),
with checked_by as their person code. Don't compare marks until both are done, and don't open the older review sheets
or keys. **Graded by one person, T1 (AI-assisted)** (`-graded-2.csv`). The other sheet was AI-simulated and only tested
the tally (now `docs/simulated/SIMULATED-blind-3-grader.csv`); there is no second grader. Tally (T1's sheet alone) in
`ai-server/results/v8draft2/tally-blind-3.json`, plan Decisions 22. **A second, real grader is still needed.**

## Before you start

- Open the CSV files in Excel or Google Sheets. Fill in only your own columns (named below). Don't sort, delete or
  reorder rows, and don't rename columns.
- Save as CSV with the same file name. In Google Sheets: File → Download → Comma-separated values. In Excel: "CSV
  UTF-8" (plain "CSV" can break Tagalog and accented letters).
- Put your name in `checked_by` for every row you decide. If two of you split a file, each person signs their own
  rows.
- If you spot a mistake in a passage's text, write it in `team_note`. Don't fix the text in the sheet. Passages are
  rewritten and checked in step A3.
- When you're done, push the file to the `ai-evidence-check` branch, or send it to the teammate who runs the scripts.

## 1. Tag every passage by animal

**Why:** the AI will soon get only passages about the pet's own animal, or about all pets. v7 gave a cat owner the
dogs' spay age because a passage mixed both. Without tags, there's no animal filter.

**File:** `docs/animal-tags/animal-tags.csv` (397 passages plus the 10 split rows at the top).
**Full instructions:** `docs/animal-tags/README.md`.

**How:** for each row, read `title` and `text`, then fill in `team_tag` (`dog`, `cat`, `all` or `other`),
`checked_by`, and `team_note` if needed. Tag by who the advice applies to, not by which animal is named. When in
doubt between one animal and `all`, don't pick `all`. Start with the rows where `look_first` is `yes`.
`suggested_tag` is a script's guess and is sometimes wrong.

**Done when** `node scripts/animal-tags.mjs` prints `checkedByTeam: 397`.

**Unblocks:**
- counting how many real questions match a passage, and the list of topics with no passage (the A2 checkpoint);
- knowing which passages to rewrite for which animal (A3);
- the animal filter in the app (A5).

## 2. Check the passage changes

Two kinds of change are waiting. Neither rewords anything. Each needs one teammate's check before it can be used.

### a. The 10 split passages

**File:** the top 10 rows of `docs/animal-tags/animal-tags.csv` (ids ending in `-dog` and `-cat`).

5 passages had separate parts for dogs and cats, and each was split into a dog passage and a cat passage. For each
split, check that it has every line for its animal and nothing only for the other animal, that nothing is reworded
(compare it with the original row further down, flagged `mixed`), and that the title still fits.

**Check these 3 credits:** `q0c19b6-cat`, `q95d19a-cat` and `qa9bf28-cat` keep a credit that is a page about dogs.
Open the credited page and check that the cat text is really on it. If it isn't, put the right source page in
`team_note`, or leave the split unapproved.

If the split is right, put `dog` or `cat` in `team_tag` and your name in `checked_by`. If it's wrong, leave `team_tag`
empty and say what's wrong in `team_note`. Details are in `docs/animal-tags/README.md` ("The 10 split passages").

### b. One sentence moved to the start (q4e6b63, first aid kit)

**File:** `ai-server/data/passages/passage_changes.csv` (one row).

The passage "What should I keep in a first aid kit for my dog and cat?" ends with an urgent line: "In an emergency, go
to a vet now and use the kit on the way, not instead of going." The live AI is sent only the first 160 words of a
passage, and this line comes after that, so the AI never sees it. The change moves that sentence to the start. **No
word is changed.** The tests check this too.

**How:** read `before` and `after`, then check that:
- the only difference is the moved sentence;
- the passage still reads correctly with it first.

Fill in `team_ok` (`yes` or `no`), `checked_by`, `checked_on` (the date), and `team_note` if needed.

**Unblocks:** once it's checked, the change goes to the teammate in charge of the AI work for an OK to go live. Then the urgent line is
sent to the live AI, and to every later version. Moving it changes nothing else: across 10,418 test and real
questions, no question gets different passages sent to the AI or a different answer shown.

**Done when** all 10 splits and the moved sentence have a decision and a name.

## 3. Confirm the 100 test questions

**Why:** the new test is 100 real owner questions kept aside to grade v6, the baseline and v8 in A6. Claude marked
each one. A person has to confirm the marks before any version answers the test, so the test isn't shaped by the
results.

**File:** `ai-server/data/a2/test_screen.csv`. The rows with `in_test` = `yes` are the 100. The next 60 are spares,
used in order when a question is replaced.

**What counts:** the definition of a "standalone owner question" is in `ai-server/data/a2/README.md`. In short: a dog
or cat owner's own question, which makes sense as the first message of a chat, and isn't a vet-level, writing or
chatbot request.

**How:** for each row, read `text` and Claude's mark (`claude_mark`, `claude_reason`), then fill in `team_mark`
(`keep` or `replace`), `checked_by`, and `team_note` (the reason, if yours differs). Your mark overrides Claude's.
If you replace any, also mark the spares in order, so the test still has 100. The script refills it in the same
order.

**Done when** all 100 test rows have a `team_mark` and a name. The test is then locked.

**Unblocks:** grading the 100 new real questions in A6 (a go-live bar row).

## 4. Taglish questions, written outside the team

**Why:** this tests whether search understands Taglish. The team's own Taglish questions can't be used, because most
are already in the library word for word as other ways of asking. New questions from the same people would make
search look better than it is.

**File:** `ai-server/data/a2/taglish_test.csv` (columns `id`, `question`, `writer`, `writer_group`, `date`).
**Full instructions:** `ai-server/data/a2/README.md` ("The Taglish test").

**Who writes them:** Taglish-speaking dog or cat owners **outside the core team** (classmates, friends, family). If
that isn't possible, teammates who did **not** write the library's other ways of asking.

**How:** give each writer only this prompt, with no access to the app or the library:

> Ask about your dog's or cat's health the way you'd type it in a chat.

Copy each question exactly as written, with no spelling fixes, one per row: `id` `tl01`, `tl02`, ...; `writer` a code
(`W1`, `W2`), not a name; `writer_group` `outside team` or `teammate (did not write phrasings)`; and the date.
Collect 20 to 30. Questions with no answer in the library are fine.

**Rules:** lock the set before A5 (write the date in the README) and don't change it after that. Never add these
questions to the library or to any training data.

**Done when** 20–30 questions are in and the lock date is written.

**Unblocks:** the go-live bar row "Taglish questions graded correct: at least as many as v6".

## 5. Write the chat lines (step A4)

**Why:** greetings, thanks, comfort and the other short lines in a reply are written by the team, not by the AI. The
app has placeholder lines (marked "[placeholder]") until yours replace them.

**File:** `docs/chat-lines/chat-lines.csv` (columns `type`, `text`, `after_loss`, `written_by`, `checked_by`,
`team_note`). One line per row. The sheet already has 3 empty rows for each type; fill in `text` and the other
columns, and add rows if you write more.

**Types.** Write at least 3 lines per type, so replies don't repeat:

| `type` | When it's used | Example (from the plan) |
|---|---|---|
| `greeting` | The owner says hi | "Hi! How's {name} today?" |
| `thanks` | The owner says thanks | "You're welcome. I hope {name} feels better soon." |
| `who` | "Who are you?" | "I'm {name}'s health companion. I answer from a checked pet health library, and I'm not a vet." |
| `comfort` | The owner is panicking ("my dog collapsed") | "I'm sorry {name} isn't feeling well." |
| `clarify` | The message is too vague to search ("she's acting weird") | "What is {name} doing differently: eating, sleeping, walking, or something else?" |
| `whichPet` | The owner has several pets and none is selected | "Which pet is this about?" |
| `outOfScope` | The question isn't about pets | "I can only help with pet health questions." |
| `noAnswer` | No checked passage answers the question | "I don't have a checked answer for that yet." |
| `grief` | The owner says their pet has died | "I'm so sorry about {name}." |
| `griefOther` | Another animal has died: a neighbour's dog, an earlier pet | "I'm so sorry for your loss." **No {name}** |
| `otherPets` | After a pet's death, when the app leaves out "go to a vet now" lines (they're written for a living pet) and the owner has other pets | "If you'd like to ask anything about {others}, I'm here." **No {name}**; `{others}` is the other pets' names |

**Rules:**
- **No health facts in any line.** Not "Chocolate is toxic to dogs", not "Vomiting can be serious". Health facts come
  only from the checked library.
- Write `{name}` where the pet's name goes. The app fills it in, or writes "your pet" when no pet is selected, so
  the line must read well both ways. `whichPet`, `griefOther` and `otherPets` lines never have `{name}`, because
  there's no pet to name. In `otherPets` lines, write `{others}` where the other pets' names go (the app writes
  "Mochi", or "Mochi and Choco").
- `after_loss`: `yes` if the line still fits after the owner has said their pet died, `no` if it asks how the pet is
  or wishes it well ("How's {name} today?", "I hope {name} feels better soon"). After a loss, the app stops using the
  `no` lines in that pet's chat.
- Keep lines short and plain. No promises ("she'll be fine"), and never claim to be a vet.
- Another teammate checks each line and signs `checked_by`.

**Done when** every type has at least 3 lines with a name in `checked_by`.

**Unblocks:** replacing the placeholder lines in the app (A5), and the numbered chat lines the training teacher
picks from (phase B).

## 6. Confirm which sentences are urgent

**Why:** urgent lines ("go to a vet now") are always kept in a reply, whatever else is cut. Today the app decides
which sentences are urgent from a list of words ("vet now", "right away", "emergency", "24-hour"...). The words also
catch facts that aren't instructions: "Many rat poisons stop the blood from clotting, and bleeding may not show right
away" counts as urgent only because of "right away". A person has to decide.

**File:** `docs/urgent-lines/urgent-lines.csv`. It lists every library sentence the word list marks as urgent: **160
sentences**, which appear 188 times in 121 of the 407 passages. A sentence that is in several passages ("Go to a vet
now.") is one row.

**Columns to read:** `sentence`; `keyword` (the word that marked it); `needs` (the header it's always shown with, for
a list item); `passages` (where it appears); `first_title` (the question of the first of those passages).

**How:** for each row, fill in:
- `team_urgent`: `yes` if the sentence tells the owner to act now because waiting could harm the pet (go to a vet or
  clinic now, call the vet right away, watch for signs and go straight away). `no` if it's a fact or general advice
  that only happens to contain the word.
- `checked_by`: your name.
- `team_note`: anything worth saying (optional).

If you know an urgent sentence that isn't on the sheet, add a row with its exact text in `sentence`, `yes` in
`team_urgent`, and your name.

**Done when** all 160 rows have `yes` or `no` and a name. After you save, the teammate who runs the scripts runs
`npx vite-node scripts/urgent-lines.mjs` (on the `v8-a5-groundwork` branch), which copies your marks into the app's code.
Until then, the app keeps using the word list.

**Unblocks:** urgent lines that are really urgent, in every reply of the baseline and v8, and in the training data
(phase B).

## After the tasks

Claude runs the scripts, reports the counts, and stops at the A2 checkpoint, where the teammate in charge of the AI
work decides the next step. Rewriting passages (A3) starts after the tags. The Taglish questions, the chat lines and
the urgent sentences don't block the A2 checkpoint.
