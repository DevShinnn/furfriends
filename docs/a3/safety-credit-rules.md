# Draft: when a line takes the safety credit (for the user to check once)

**Credit:** "Safety advice: FurFriends team (our own cautious guidance, not from the source and not vet-reviewed)".
**User's rule (2026-11-29):** it covers only cautious instructions, never facts or numbers. Stricter timings stay
under it.

Nothing is tagged in the library yet. `python ai-server/a3_safety_rules.py` applies these rules to the A3 flagged
sheet → `docs/a3/safety-rule-preview.csv` (every flagged line, with `would_tag`, the kind, or why not).

## The rules

A line takes the safety credit only if **all four** hold:

1. **No source says it.** The A3 check didn't find it on its credited page. Also, no person found it there (a review
   note like "matches the page") and no person chose a source fix, rewording or removal for it. A cautious line that
   a page does say keeps that page's credit.
2. **It is an instruction.** It starts with an instruction word, after an optional lead-in ("If …,", "For …,",
   "Otherwise,", "…:"), or it says "should (not)".
3. **Its action is one of five kinds:**

   | Kind | Examples from the library |
   |---|---|
   | Go now | "Go to your vet or the nearest 24-hour clinic now." "Don't wait for signs to appear." |
   | See or call your vet | "See your vet within 24 hours." "Call your vet if mild signs do not improve or you are unsure." |
   | Call ahead | "Call the clinic ahead so they can prepare." "Tell the clinic it's a male cat who can't pee, so they can be ready." |
   | Bring the label or pack | "Bring the pack so the vet can check the ingredients." "Bring the product label, or ask the neighbor what was used." |
   | Don't give or do something | "Don't give human medicines unless your vet tells you to." "Never pull out an object stuck in the eye." "Wear gloves if you need to handle wounds." |

4. **It states no fact.** It has no number except an hours timing ("within 24 hours", "24-hour clinic"), and no %,
   dose or unit. It also has no reason clause carrying a health fact ("because", "since", "can cause", "may",
   "means", "is a sign"). A line that mixes an instruction with a fact is split in the A3 rewrite. Only its
   instruction part can take the credit.

## How well the draft matches T1's decisions (158 reviewed lines)

- **T1's safety lines:** 23 of the 24 that T1 put under the safety credit are tagged (18 from the risk 1–2 review, 6
  from the calibration sample).
  - The one miss, s038 "Hasn't eaten properly for 24 hours", is a list item under a "go now if:" heading, not an
    instruction. **Open question:** should list items under a tagged heading take the credit too?
- **Other reviewed lines:** 50 of the other 134 are also tagged.
  - 47 were kept by T1 with no note. These are cautious lines like "Go to your vet or the nearest 24-hour clinic now."
    T1 kept them but didn't say whether a page says them.
  - 3 were kept with a note. s064 ("verify the diabetes line"), s076 and s077 ("the teacher saw only references")
    may be on their pages; check them on the full page first.

## On the whole flagged sheet (699 rows)

**117 lines would be tagged:**

| Risk group | Tagged |
|---|---|
| Risk 1 | 11 |
| Risk 2 | 70 |
| Risk 3 | 36 |

| Kind | Tagged |
|---|---|
| See or call your vet | 47 |
| Don't give or do | 32 |
| Go now | 27 |
| Bring the label or pack | 9 |
| Call ahead | 2 |

76 risk-3 lines are instructions of other kinds and are not tagged. Examples: "Keep fresh water available." and
"Keep your dog out of floodwater and puddles when you can." Those go to the A3 line-by-line rewrite.

## For the user to decide

- **First-aid "don'ts".** "Don't dunk him in a tub of cold water." and "If blood soaks through, don't pull the cloth
  off." pass the rules as "don't do" instructions. They are cautious, but they are first-aid content: should they
  take the safety credit, or need a source?
- **List items under a tagged heading** (s038).
- **The five kinds.** Add or remove a kind, for example "keep him calm on the way".
