# What the assistant can't answer yet

The FurFriends AI only answers from checked passages. When none is about the question, it says it doesn't have a
checked answer. That's the right reply, but some of these questions are ones owners will keep asking. This list
comes from the labelled questions in `ai-server/data/retrieval_eval.jsonl` that the library has no answer for
(October 2026).

**Only add answers through the usual process**, so every fact has a source and a person who checked it:
1. Add a row to `ai-server/data/open/researched_basics.csv` (or `researched_qa.csv`) in your own words, with the
   exact pages you used in `source`, other ways owners ask it (Taglish too) in `also_asked`, and your name in
   `checked_by` once you have checked it against the source. `prepare_data.py` warns about rows with no `checked_by`.
2. Add the source to `ai-server/data/SOURCES.md` if it's new.
3. `python prepare_data.py`, then `npm run knowledge` (rebuilds the app's index).
4. Questions in `retrieval_eval.jsonl` that the new row answers need its id in their `relevant` list. Otherwise
   the evaluation counts a right answer as wrong. Then run `npm run eval:retrieval -- --calibrate` and `npm test`.

Don't write answers from memory or from an AI. The assistant tells owners it only uses checked sources.
(The v7 *training* answers in `ai-server/data/written_answers.jsonl` are a different thing: they only reword
checked answers that are already in the library, add no facts, pass the app's evidence check, and two teammates
check a sample: `docs/answer-review/`.)

## First: everyday questions that lost their answer
Since 2026-10-30 the assistant answers only from checked sources. Pets Stack Exchange answers are owners' opinions
that nobody checked, so they're no longer searched (`scripts/build-knowledge.mjs`). These questions were only
answered by them, and owners ask them often:

| Question | Where to look |
|---|---|
| r09 Can cats drink cow's milk? | Cornell Feline Health Center, Merck (pet owner): feeding cats |
| s01 Can I give my cat dog food? | Cornell Feline Health Center, Merck: cats' nutritional needs (taurine) |
| r19 How do I introduce a new cat to my other cat? | Cornell Feline Health Center, ASPCA: introducing cats |
| r22 How can I tell if my cat is in pain? | Cornell Feline Health Center, Merck: signs of pain in cats |
| r24, f09 My dog is afraid of fireworks | ASPCA, Merck (pet owner): noise fears in dogs |
| r26 Can I use human shampoo on my cat? | Merck, VCA Animal Hospitals: bathing cats |
| s02 Why does my cat knead blankets? | Cornell Feline Health Center: cat behaviour |
| s06 Why does my cat bring me dead lizards? | Cornell Feline Health Center: hunting behaviour |
| w04 Is it normal for cats to sleep most of the day? | Cornell Feline Health Center, Merck: normal cat behaviour |
| r33 Are aspins healthier than purebred dogs? | Only if a published source covers mixed-breed health; otherwise leave it unanswered |

## Also worth adding (owners ask these, and published guidance exists)
| Topic | Example questions | Where to look |
|---|---|---|
| Breeds and hot, humid weather | o01–o04, m01, w06: "Is a Siberian Husky suitable for the Philippines?" | Merck Veterinary Manual (pet owner) on heatstroke and brachycephalic breeds; breed-club care pages. The answer should be about heat risk and care, not a ranking of breeds. This is the question from the original bug report. |
| Fruits not yet covered | o09: "Can my dog eat durian?" | ASPCA Animal Poison Control and Merck pages on fruit; say so plainly if no source covers durian. |
| Taking a pet abroad | o20: "Can I take my cat with me when I move to Japan?" | Bureau of Animal Industry (export permit) and the destination country's official animal-import page. Point owners to those pages rather than listing rules that change. |
| Local rules on how many dogs | o28: barangay limits | These are city or barangay ordinances, so the answer can only say to ask the barangay or city vet's office. |

## For A3 (v8 plan): gaps the animal filter opens

The v8 app sends only passages tagged for the pet's animal, or for all pets. Where the only passage on a topic is
for the other animal, owners of this animal get no answer. Write a passage for them in A3; don't retag the other
animal's passage `all`, because that would send its facts to the wrong animal.

| Topic | Example | Why there's a gap | Where to look |
|---|---|---|---|
| Dog drinking more water than usual | r18 "My senior dog is drinking a lot more water than usual" | The only passage on it, qf8b878 ("How much water should my pet drink, and how do I spot dehydration?"), is from Cornell's Feline Health Center and has facts only for cats, so it stays tagged `cat` (user's decision, 2026-11-28) | Merck Veterinary Manual (dog owners): increased thirst and urination |

## For A3: owner questions with no passage (search diagnostic, 2026-11-28)

Found by the v8-draft teacher checks (v8 plan, Decisions 21): real owner questions from the training prompts where
the passages sent don't answer the question and the library has no passage that does. The right reply today is "I
don't have a checked answer". A passage for each is written in A3 from a checked source, or the topic is moved to
"Better left unanswered".

| Topic | Example | Note |
|---|---|---|
| Bringing home a kitten when the resident cat is aggressive | a2-12849 "Is it ok to adopt a kitten if you have a murderous cat?" | The library's adoption passages are about disease risk, not introducing cats |
| Benzodiazepines given through the nose for an emergency seizure | a2-01113 "Can benzodiazepines be given nasally for emergency seizure treatment" | Vet-level drug question: probably only "ask your vet about a seizure plan" fits an owner app |
| Checking a dog's blood glucose at home | a2-02061 "How do you take blood glucose in a dog" | No passage on diabetes monitoring |
| Feeding a dog with thyroid disease | a2-00789 "...best nutrition options for my middle aged dog that was recently diagnosed with thyroid disease..." | No passage on thyroid disease or diets for it; brand recommendations stay out ("Better left unanswered") |
| Side effects of pain injections (Librela) | a2-12655 "My dog died four days after her second Librela injection..." | No passage on Librela or its side effects; the message is also a death, which grief handling answers first |
| What's normal after a vaccination | a2-02976 "dog had vaccination ten days prior" | Nothing is asked; the library has no passage on vaccine reactions |

## Checked answers that only partly answer a question
Found on 2026-11-20 while writing v7's training answers (`ai-server/written_answers.py`). These questions are in the
library as "other ways owners ask" a checked answer, but that answer doesn't fully cover them, so the AI can only
give part of an answer. Adding a checked answer for each (the usual process above) fixes the library and the next
model's training.

| Question (as in the training data) | What the checked answer it uses doesn't cover |
|---|---|
| cat spraying in the house | It is about peeing outside the litter box, not spraying (marking). |
| how much should I feed my puppy; how much water should my cat drink; how much exercise does my old dog need? | No amounts. |
| kailan ang unang bakuna ng tuta; kailan dapat turukan ng anti-rabies ang aso; rabies vaccine schedule philippines | No age for the first shot, only "every 2 to 3 weeks until about 4 months" and "yearly, by law". |
| when to deworm a new kitten | No age or interval for kittens. |
| yearly rabies shot (asked about a cat) | The law's yearly rule is written for dogs. |
| my cat was bitten by a stray cat | The answer is about a stray dog biting a dog. |
| my kitten has diarrhea | Rules for puppies and adult pets only. |
| my old dog is stiff and limps after resting | Limping in general, nothing on stiffness after rest. |
| my cat's ears are dirty and itchy | Ear mites only; nothing on dirty ears or discharge. |
| my cat pooped out a worm; there are worms in my cat's poop | Only rice-like tapeworm segments. |
| my cat is losing hair → how about puppies? | Hair loss in dogs, nothing on puppies. |
| "bleeding that won't stop" (first aid) | Made from the snake-bite guide's signs; a question about bleeding should get the bleeding guide. |
| "restless, pacing, can't get comfortable" (first aid) | Made from the bloat guide's signs; restlessness alone has many causes. |

## Better left unanswered
Prices and costs (o08, o23, m09), brands and insurance (o11, o22), particular clinics (o24, which the clinic
locator covers), pet names (o18), and things that aren't cat or dog care (o05, o06, o10, o12–o14, o16, o17, o19,
o21, o25, o27). Prices and brands change and FurFriends can't check them. The rest are outside what the app is for.
