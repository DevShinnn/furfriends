# Real owner questions (v8 plan, step A2)

Made by `python ai-server/a2_questions.py fetch` (downloads) and `python ai-server/a2_questions.py build` (everything
here). Only the **questions** of other datasets are used. Their answers are never used, for training or anything else.

| File | What it is |
|---|---|
| `questions.jsonl` | Every gathered row: source, reference, text, language (`lang`), why it was dropped or what it is (question, follow-up, chat line), topic |
| `test_screen.csv` | Screening of the new 100-question test (below). Claude's marks and the team's confirmations |
| `test_real_100.jsonl` | The new test: 100 real owner questions, kept aside. Nothing close to them is used elsewhere |
| `report.json` | The counts per source and filter, the topic mix, and samples of every filter |
| `raw/` | The downloaded files. Not in git; `fetch` gets the same ones again |

## Sources

All licences were checked on Hugging Face on 2026-11-27. None of the datasets is gated.

| Source | Pinned version (revision) | Licence | What is used |
|---|---|---|---|
| [Big Red Bark Chat evaluation](https://huggingface.co/datasets/Sr523/big-red-bark-chat-evaluation), Cornell University | `93a852b8c9d9e75968adec722cf043949d5299ab` (`brbc_dataset.json`) | MIT | The owners' messages (12,385). The chatbot's replies were written by an AI and are never used |
| [LoTTE](https://huggingface.co/datasets/colbertv2/lotte), lifestyle part | `1a87807da631e4197d77f7e720c38941abcf26d1` (`lifestyle/dev_qas.forum.jsonl`, `dev_qas.search.jsonl`) | Apache 2.0 for the dataset; the questions are from Stack Exchange (CC BY-SA, see credit below) | The 107 pet questions (Pets Stack Exchange) |
| [Pet Health Symptoms](https://huggingface.co/datasets/karenwky/pet-health-symptoms-dataset) | `601b30ed6a62606ca94b4f89fe981346d7a7ed01` (`data/train-00000-of-00001.parquet`) | MIT (AI-generated) | The "Owner Observation" lines about a dog or cat (not the "Clinical Notes") |
| The team's 382 training questions | `ai-server/data/written_answers.jsonl` | Ours | All, including 65 in Tagalog/Taglish |

### Credit for the LoTTE questions

The LoTTE pet questions were written by users of [Pets Stack Exchange](https://pets.stackexchange.com). Stack Exchange
content is licensed under [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/) (versions 2.5, 3.0 or 4.0,
depending on when it was posted), which requires credit to the site and its authors. LoTTE does not give the authors'
names. Each LoTTE row keeps its LoTTE file and question id (`ref`), and the "search" questions keep their link to the
Stack Exchange page (`url`). If `questions.jsonl` is shared, its LoTTE rows stay under CC BY-SA.

## What counts as a standalone owner question

This definition was written on 2026-11-27, before any screening. It is used to screen the new 100-question test.

A message is a **standalone owner question** when all of these are true:

1. **It's from a pet owner,** or someone about to get a pet. It isn't a vet, vet student or researcher asking for
   professional or textbook knowledge (anatomy, drug mechanisms, lab methods, treatment protocols).
2. **It's about a dog or cat:** health, care, feeding, behaviour or safety, of their own pet or of dogs or cats in
   general.
3. **It makes sense as the first message of a chat.** It doesn't need an earlier turn to be understood ("he" or "she"
   meaning the pet is fine; "this" or "that" pointing at something said before is not).
4. **It asks something or describes a worry.** A statement like "My dog has been limping since yesterday" counts, and
   so does a search-style query like "puppy hiccups".
5. **It isn't** a writing request, a question about the chatbot, a greeting or thanks, or about another animal.

Whether the library can answer it doesn't matter. A question with no checked answer is still a fair test: the right
reply is "I don't have a checked answer".

When a question fails, it is marked `replace` with one reason: `follow-up`, `vet-level`, `off-topic`, `writing
request`, `chat`, `other animal`, `not English`, `unclear`.

## Screening the new test

1. The real questions left (Big Red Bark and LoTTE) are put in one random order (seed 2026).
2. They're screened in that order. A question marked `replace` is skipped, and the next one is taken, until 100 are
   in. `test_screen.csv` also lists the next 60, so they can be screened ahead.
3. Claude marks first (`claude_mark`, `claude_reason`). A teammate confirms every mark: `team_mark` (`keep` or
   `replace`), `checked_by`, and `team_note` (the reason, if different). A team mark overrides Claude's.
4. After any change, run `build` again. It keeps the marks, refills the test in the same order, and drops from every
   other use anything within cosine 0.85 of the final 100.
5. `report.json` (`newTestScreening`) counts how many were replaced and why. **Screening is finished before any version
   answers the test.**

Note for the thesis: almost all of the test comes from Big Red Bark, because LoTTE has only 72 pet questions left after
filtering (Big Red Bark has 7,844).
