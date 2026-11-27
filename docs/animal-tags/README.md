# Tagging the library by animal (v8 plan, step A1)

The AI will soon be sent only passages about the pet's animal, or about all pets. A cat's chat must never get a
passage that is only about dogs. To do that, every passage in the library needs a correct animal tag, checked by a
teammate.

The library has 610 entries: **397 passages** and 213 other ways of asking for one of them. Those 213 take their
passage's tag, so only the 397 passages are in `animal-tags.csv`. There are also **10 new split passages** at the top
of the sheet (see below).

## What to do

1. Open `animal-tags.csv` in Excel or Google Sheets.
2. For each row, read `title` and `text`, then fill in:
   - `team_tag`: one of `dog`, `cat`, `all`, `other` (meanings below)
   - `checked_by`: your name
   - `team_note`: anything worth saying (optional)
3. Start at the top. The 10 split rows come first, then the 70 rows where `look_first` is `yes`. For those 70 the
   script's suggestion differs from today's tag, or something needs a closer look (`flags`). In the other 327 rows
   the suggestion matches today's tag: confirm it or change it.

`suggested_tag` is a guess from which animals the passage names. It is sometimes wrong. For example, the "Hit by a
vehicle" first-aid guide is suggested as `dog` only because its text names dogs once.

## The tags

**Tag by who the advice applies to, not by which animal is mentioned.** "Hit by a vehicle" names dogs once, but the
advice is for any pet, so it's `all`. A passage about washing your hands after handling pets is for every pet owner,
so it's `all` even though it's about people.

| Tag | Use it when |
|---|---|
| `dog` | The advice is only for dogs, or has a fact that's true only for dogs |
| `cat` | The advice is only for cats, or has a fact that's true only for cats |
| `all` | All the advice is true for both dogs and cats |
| `other` | The advice is only for other animals (hamsters, rabbits, wildlife), so it would never help a dog or cat owner. It won't be sent in a dog's or cat's chat, but stays in the library |

**When in doubt between one animal and `all`, don't tag `all`.** An `all` passage with a fact for only one animal is
how a cat owner gets a dog's spay age.

## The 10 split passages

5 passages had separate parts for dogs and cats ("Cats: ...", "Dogs: ..."). The spay passage is one of them: it is
how v7 gave a cat owner the dogs' spay age. Each was split into a dog passage and a cat passage (ids ending `-dog`
and `-cat`) **without rewording**. A split is the original's own lines, without the other animal's part. Lines for
both animals (the intro, shared tips, the closing) are in both splits. Each split keeps the original credit. The other
ways of asking went to the split whose animal they name.

For each split, check:

- it has every line for its animal and nothing that's only for the other animal;
- nothing is reworded (compare with the original row, which is further down the sheet with a `mixed` flag);
- the title still fits (only "dog or cat" / "pet" was swapped for the animal);
- the credit: 3 cat splits (`q0c19b6-cat`, `q95d19a-cat`, `qa9bf28-cat`) keep a credit that is a page about dogs (see
  `flags`). Open the credited page and check that the cat text is actually on it. If it isn't, find the real source
  page and put it in `team_note` (fixing a credit isn't rewording), or leave the split unapproved.

If it's right, put `dog` or `cat` in `team_tag` and your name in `checked_by`. If it's wrong, leave `team_tag` empty
and say what's wrong in `team_note`. A split isn't used until it is approved. Until both splits of a passage are
approved, the original stays in the library as it is: tag it `all`.

## After tagging

Save the file as CSV with the same name, then run:

```
node scripts/animal-tags.mjs
```

It keeps what you wrote and prints `checkedByTeam` (passages with a tag and a name) and `splitsApproved`. Step A1 is
done when they are 397 and 10.

## Draft tags (2026-11-28, for the v8-draft training tonight)

`draft-tags.csv` has a draft tag for every passage, made by a script from the passage's own words: `draft_tag`, a
one-line `reason`, and `unsure` = `yes` where the words don't settle it (107 of 407: they name both animals, disagree
with today's tag, or have a flag). First-aid guides are drafted `all`. **These are not team tags.** Tonight's training
uses a confirmed `team_tag` from `animal-tags.csv` where there is one, and the draft tag otherwise; the report says how
many were unconfirmed. Keep tagging in `animal-tags.csv`; start with the `unsure` rows.
