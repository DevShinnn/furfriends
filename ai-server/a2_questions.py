"""v8 plan, step A2 (2026-11-27): real owner questions from other datasets, used for their QUESTIONS only.

    python a2_questions.py fetch     downloads the public files into data/a2/raw/ (not kept in git), pinned to the
                                     dataset revisions below, so the same files can be fetched again
    python a2_questions.py build     → data/a2/questions.jsonl (every row, with why it was dropped or what it is),
                                       data/a2/test_screen.csv (screening the new test, kept between runs),
                                       data/a2/test_real_100.jsonl (the 100 real questions kept aside as a new test),
                                       data/a2/report.json (the counts)

Sources and licences: data/a2/README.md. In short (checked on Hugging Face 2026-11-27, none gated):
  - Big Red Bark Chat evaluation, Cornell (MIT): 12,385 rows of one message and the chatbot's reply. The replies were
    written by an AI chatbot: never used. The rows carry no conversation or turn number, so a follow-up ("and
    hypoallergenic food?") can only be told apart by its wording: those are kept aside as wording examples for second
    turns, as the plan says.
  - LoTTE, lifestyle part (Apache 2.0; the questions are from Stack Exchange, CC BY-SA, which requires credit). Only
    the dev half has a pets forum: its "search" questions link to pets.stackexchange.com and their answers are passages
    619–8406, the first block before lifehacks (10363 on). A dev "forum" question (no link) is a pets question when all
    its answers are before 10363. Parenting questions are in another block, so they're left out by this.
  - Pet Health Symptoms (MIT, AI-generated): only its "Owner Observation" lines about a dog or cat.
  - The team's 382 training questions (data/written_answers.jsonl).

Filters, in this order; each dropped row keeps its reason (word rules, so some are wrong both ways — read the samples
in report.json): redacted, writing request, not English (public datasets only: the team's Tagalog/Taglish questions
are what the app's users type, so they're kept and tagged lang "tl" — user's decision 2026-11-27), very long (over 60
words: Big Red Bark's longest 7%, mostly pasted histories), other animals, vet/clinical (doses, lab values,
prescription drugs, vet-to-vet wording), pure behaviour (LoTTE only, as the plan says). What's left is a question, a
follow-up or a chat line. A chat line is a greeting, thanks or a question about the bot. A follow-up needs the
previous turn: it starts with "and/but/so/what about...", says "this/that/it/they" without naming a pet, body part or
"my", answers the bot ("yes, ...", "it's ..." with no question mark) or is a fragment ("Three days"). "he/she" don't
make a follow-up: in a pet's chat they mean the pet. Checked by reading 2 random samples of 50 kept real questions:
34 and 35 were standalone owner questions; the rest were follow-ups, vet-level or off-topic questions the rules
missed, and a few chat lines.

Questions are compared as the app's search sees them (all-MiniLM-L6-v2 on withEnglish(text), scripts/with-english.mjs):
de-duplicated (same words, then cosine ≥ 0.95) and dropped when close to a test question (cosine ≥ 0.85 to any question
of the benchmark, the pet test or the other eval sets), and, once the new test is chosen, when close to one of its 100.

The new test (pick_test): the real questions left (Big Red Bark and LoTTE) in one random order (seed 2026), screened in
that order against the definition in data/a2/README.md; a question marked "replace" is skipped for the next one, until
100 are in. Claude marks first; the team confirms every mark in data/a2/test_screen.csv. Screening is finished before
any version answers the test. Topics are word rules (TOPICS).
"""
import csv
import json
import os
import random
import re
import subprocess
import sys
import urllib.request
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "data" / "a2" / "raw"
OUT = HERE / "data" / "a2"

FILES = {
    "brb": ("Sr523/big-red-bark-chat-evaluation", "93a852b8c9d9e75968adec722cf043949d5299ab", ["brbc_dataset.json"]),
    "lotte": ("colbertv2/lotte", "1a87807da631e4197d77f7e720c38941abcf26d1",
              ["lifestyle/dev_qas.forum.jsonl", "lifestyle/dev_qas.search.jsonl",
               "lifestyle/test_qas.forum.jsonl", "lifestyle/test_qas.search.jsonl"]),
    "phs": ("karenwky/pet-health-symptoms-dataset", "601b30ed6a62606ca94b4f89fe981346d7a7ed01",
            ["data/train-00000-of-00001.parquet"]),
}
LOTTE_PETS_BELOW = 10363   # first lifehacks answer passage in the dev collection
MAX_WORDS = 60
NEAR_DUPLICATE = 0.95
NEAR_TEST = 0.85
TEST_SIZE = 100
SEED = 2026
SCREEN = OUT / "test_screen.csv"
LOCK = OUT / "test_lock.json"   # the locked 100 (2026-11-28): build stops if the test it draws differs
SCREEN_COLS = ["order", "id", "source", "ref", "url", "text", "in_test", "claude_mark", "claude_reason", "team_mark", "checked_by", "team_note"]
SPARES = 60   # candidates listed after the test's last one, so they can be screened ahead


def fetch():
    for key, (repo, rev, paths) in FILES.items():
        for p in paths:
            out = RAW / key / p.replace("/", "__")
            if out.exists():
                print(f"have {out.relative_to(HERE)}")
                continue
            out.parent.mkdir(parents=True, exist_ok=True)
            url = f"https://huggingface.co/datasets/{repo}/resolve/{rev}/{p}"
            urllib.request.urlretrieve(url, out)
            print(f"{out.relative_to(HERE)}  {out.stat().st_size:,} bytes")


# ---------------------------------------------------------------- the rules
R = lambda p: re.compile(p, re.I)
DOGCAT = R(r"\b(dogs?|pupp(?:y|ies)|pups?|canines?|cats?|kittens?|kitty|kitties|felines?|aso|pusa)\b")
ANIMAL = R(r"\b(dogs?|pupp(?:y|ies)|pups?|canines?|cats?|kittens?|kitty|kitties|felines?|pets?)\b")
# Words that name another animal but are also food, poison or a treat are taken out first.
NOT_ANIMAL = R(r"\b(bird flu|rat poison|mouse poison|rat bait|fish oil|fish skin|chicken (?:and|&) rice|horse ?fly|pig'?s? ears?|rabbit ears?|bully sticks?|deer antlers?|rawhide)\b")
OTHER = R(r"\b(rabbits?|bunn(?:y|ies)|hamsters?|guinea pigs?|gerbils?|ferrets?|chinchillas?|birds?|parrots?|budgies?|parakeets?|cockatiels?|chickens|hens|roosters?|horses?|ponies|pony|donkeys?|cows|cattle|goats|sheep|pigs|piglets?|alpacas?|llamas?|reptiles?|lizards?|geckos?|bearded dragons?|turtles?|tortoises?|frogs?|axolotls?|goldfish|bettas?|hedgehogs?)\b")
MY_OTHER = R(r"\b(?:my|our|pet|her|his)\s+(?:\w+\s+)?(rabbits?|bunn(?:y|ies)|hamsters?|guinea pigs?|gerbils?|ferrets?|rats?|mice|mouse|birds?|parrots?|chickens?|hens?|ducks?|horses?|pony|goats?|sheep|pigs?|snakes?|lizards?|turtles?|tortoises?|fish|goldfish|bettas?|hedgehogs?)\b")
REDACTED = R(r"\[REDACTED\]")
WRITING = R(r"^\s*(?:please\s+|can you\s+|could you\s+)?(?:write|rewrite|re-write|draft|compose|generate|paraphrase|summari[sz]e|translate)\b"
            r"|\b(?:blog|article|essay|poem|story|caption|tagline|slogan|newsletter|seo|keywords?|micro-?niche|headlines?|outline|post for|social media|instagram|tiktok|youtube|e-?book)\b"
            r"|^\s*(?:list|give(?: me)?|suggest|name)\s+\d+\b|\blist \d+ more\b")
EN = set("the a an and or but is are was were be been do does did have has had i my me you your he she it its they them we our this that "
         "these those what why how when where which who can could should would will to of in on at for with from about not no yes if so as by "
         "after before her his him".split())
# Function words of the other languages seen in the data (Portuguese, Spanish, Tagalog, German, French). A message is
# "not English" when it has 2+ of them and no more English ones, or mostly non-Latin letters.
FOREIGN = set("não nao uma um os eu sou ela ele caso seja estou procurando sobre em com para que de da do dos das meu minha "
              "el la los las es mi perro gato por con está esta muy qué como "
              "ang ng mga ko mo sa na ba po pwede puwede kahit saan paano ilang bakit ano yung siya kasi lang "
              "ist ein eine der die das und nicht beim oder ich mein meine hund katze "
              "le les mon ma est chat chien pour avec une".split())
# Tagalog words that mark a question as Tagalog/Taglish (lang "tl"); not "may" or "na", which are English words too.
TAGALOG = set("ang ng mga ko mo sa ba po pwede puwede kahit saan paano ilang bakit ano yung siya kasi lang naman niya hindi "
              "aso pusa tuta kuting gaano kailan dapat".split())
CLINICAL = R(r"\b(?:mg|mcg|ml|cc|mg/kg|iu)\b|\d\s?(?:mg|ml|mcg)\b|\bdos(?:e|es|age|ing)\b|\b(?:my|this|the|a) patients?\b|\bvet (?:tech|student|nurse)s?\b"
             r"|\b(?:as an?|i am an?|i'm an?) (?:vet|veterinarian|technician|dvm)\b|\bindicated\b|\bcontraindicat|\bprotocol\b|\bdifferentials?\b"
             r"|\bpharmaco|\bhalf-life\b|\bprothrombin\b|\bcystatin\b|\bhematocrit\b|\bpcv\b|\bcbc\b|\bhistopath|\bcytolog|\bimmunohisto"
             r"|\b(?:alt|alp|bun|sdma|creatinine|t4|cortisol|glucose)\s*(?:levels?|values?|of|is|was|at|=|\d)|\bradiation\b|\bsbrt\b|\bchemo(?:therapy)?\b"
             r"|\b(?:gabapentin|trazodone|apoquel|cytopoint|prednis(?:one|olone)|metronidazole|doxycycline|amoxicillin|clavamox|cephalexin|carprofen"
             r"|rimadyl|meloxicam|metacam|galliprant|vetmedin|pimobendan|enalapril|benazepril|furosemide|lasix|phenobarbital|levetiracetam|keppra"
             r"|vetsulin|methimazole|sildenafil|zoloft|sertraline|fluoxetine|prozac|naltrexone|sucralfate|omeprazole|famotidine|cerenia|maropitant"
             r"|ondansetron|mirtazapine|tramadol|buprenorphine|ivermectin|fenbendazole|panacur|praziquantel|diphacinone|brodifacoum|warfarin|vitamin k)\b"
             # vet-school and lab-result questions: anatomy, physiology, reading test results
             r"|\b(?:anatom\w*|axis|genome|patho-?physiolog\w*|physiolog\w*|histolog\w*|embryolog\w*|navle|vet school"
             r"|veterinary students?|discharge instructions|nasogastric|bolus|platelets?|lab (?:values|results)|blood ?work results"
             r"|(?:liver|kidney) values|elevated \w+|mechanism of)\b")
BEHAVIOUR = R(r"\b(train(?:ing|ed)?|tricks?|bark(?:s|ing)?|meow(?:s|ing)?|bit(?:e|es|ing)|knead(?:s|ing)?|purr(?:s|ing)?|play(?:s|ing)?|aggressi\w*|dominan\w*|obedien\w*"
              r"|leash|crate|potty|house ?break\w*|introduc\w*|behaviou?r\w*|why does (?:my|a|the)|why do (?:dogs|cats)|sociali[sz]\w*|fetch|jump(?:s|ing)? on|chas(?:e|es|ing)|growl\w*|hiss\w*)\b")
HEALTH = R(r"\b(sick|ill|vets?|veterinar\w*|pain|hurt\w*|injur\w*|bleed\w*|blood|vomit\w*|throw\w* up|diarrh\w*|poop\w*|stool|pee\w*|urin\w*|appetite|eat\w*|food|diet|weight"
           r"|lump\w*|swell\w*|infect\w*|itch\w*|skin|fur|hair loss|fleas?|ticks?|worms?|parasit\w*|vaccin\w*|spay\w*|neuter\w*|teeth|tooth|dental|breath\w*|cough\w*"
           r"|sneez\w*|limp\w*|seiz\w*|poison\w*|toxic|allerg\w*|medic\w*|disease|cancer|tumou?r|surgery|health\w*|old|senior|pregnan\w*|in heat|sleep\w*|lethargic)\b")
CHAT = R(r"^\s*(?:hi|hello|hey|good (?:morning|afternoon|evening)|thanks?|thank you|thx|ty|ok(?:ay)?|great|cool|got it|perfect|awesome|nice|wow|sure|bye|goodbye)\b")
THANKS = R(r"^\s*(?:thanks?|thank you|you(?:'ve| have) been (?:very |so |really )?helpful|i appreciate)\b")   # thanks, with no new question
YESNO = R(r"^\s*(?:yes|yeah|yep|no|nope|ok(?:ay)?|sure|maybe)\W*$")
META = R(r"\b(can i ask|are you (?:a|an) (?:vet|ai|bot|robot|human|real|person)|who are you|what are you|what can you do|how does this (?:work|app))\b")
FOLLOW_START = R(r"^\s*(?:and|but|so|also|or|what about|how about|what if|then)\b")
ANSWER_START = R(r"^\s*(?:yes|yeah|yep|no|nope|it|it's|its|he's|she's|they|they're|that|this|these|those)\b")   # a reply to the bot, when not a question
FOLLOW_ANY = R(r"\b(you (?:said|mentioned|suggested|recommended)|as you said|earlier|previous(?:ly)?|the above|tell me more|explain more|more (?:info|information|details|examples|ideas)|what else|anything else)\b")
DEICTIC = R(r"\b(this|that|these|those|it|them|they)\b")   # not he/she: in a pet's chat they mean the pet
MINE = R(r"\b(my|our)\b")   # "my Chihuahua": about the owner's own pet, so it stands alone
ASKS = R(r"^\s*(what|why|how|when|where|which|who|can|is|are|does|do|should|could|would|will)\b")
BODY = R(r"\b(paws?|ears?|eyes?|nose|mouth|teeth|tooth|gums?|skin|fur|coat|tail|legs?|belly|stomach|vomit\w*|diarrh\w*|poop\w*|pee\w*|urine|blood|lumps?|bumps?|rash|itch\w*|cough\w*|sneez\w*|limp\w*|seiz\w*|breath\w*|food|eat\w*)\b")

# First match wins; urgent and specific topics come first. Words added 2026-11-27 after reading 50 random questions
# with no topic: heat and hot pavement, wounds, exercise, age ("dog years", "is 13 old"), labour, DCM, sarcomas,
# swollen, IBD/colitis, foods (corn, rice, canned fish, biscuits, fish oil...), medicines (antihistamines, CBD, Librela),
# seborrhea, glucose, CDS/cognitive, hiding.
TOPICS = [
    ("emergency", r"\b(emergenc\w*|hit by|accident|bleed\w* (?:a lot|heavily|badly|won't stop)|unconscious|collaps\w*|not breathing|can'?t breathe|seiz\w*|convuls\w*|chok\w*|heat ?stroke|bloat\w*|gdv|broken (?:bone|leg)|fractur\w*|drown\w*|electrocut\w*)"),
    ("poison & swallowed things", r"\b(poison\w*|toxic\w*|ate (?:a|an|some|the|my|his|her)|swallow\w*|ingest\w*|chocolate|grapes?|raisins?|onions?|garlic|xylitol|lil(?:y|ies)|antifreeze|bleach|paracetamol|acetaminophen|tylenol|ibuprofen|advil|aspirin|essential oils?|marijuana|edibles?)"),
    ("heat & hot weather", r"\b(hot (?:weather|days?|sidewalks?|pavement|asphalt|cars?|summer)|overheat\w*|cool (?:down|off|your|my|him|her|them)|very hot|too hot|summer|sun ?burn\w*|humid\w*|heat (?:wave|index))"),
    ("vaccines", r"\b(vaccin\w*|shots?|boosters?|rabies|parvo\w*|distemper|dhpp\w*|fvrcp|leptospir\w*|5-in-1|6-in-1)"),
    ("parasites", r"\b(fleas?|ticks?|worms?|deworm\w*|heartworms?|parasit\w*|mites?|mange|giardia|coccidia|lice|tapeworms?|roundworms?|hookworms?)"),
    ("wounds & injuries", r"\b(wounds?|lacerat\w*|bleed\w*|injur\w*|sprain\w*|bitten|scrapes?|torn (?:nail|pad)|(?:a|deep|small|open) cuts?|cut (?:on|his|her|its) (?:paw|pad|leg|ear|face))"),
    ("skin & coat", r"\b(itch\w*|scratch\w*|skin|rash\w*|hair loss|hair|bald\w*|fur|coat|shed\w*|hot spots?|dandruff|flak\w*|scabs?|allerg\w*|derm\w*|seborr\w*|lick\w* (?:his|her|its) (?:paws?|skin))"),
    ("ears & eyes", r"\b(ears?|eyes?|conjunctiv\w*|tear stains?|squint\w*|blind\w*|deaf\w*|cataracts?|glaucoma|cherry eye|uveitis|cornea\w*)"),
    ("brain & nerves", r"\b(neurolog\w*|head tilt|stroke|vestibular|tremor\w*|shak\w*|horner\w*|syncope|faint\w*|dizz\w*|circling|wobbler\w*)"),
    ("liver & blood tests", r"\b(liver|hepat\w*|anemi\w*|anaemi\w*|blood ?work|blood (?:count|test)s?|enzymes?|jaundice|yellow gums)"),
    ("infections", r"\b(infect\w*|fungal|pneumonia|brucell\w*|lepto\w*|bacteri\w*|virus\w*|viral|fever|lyme|kennel cough|fip|felv|fiv)"),
    ("digestion & appetite", r"\b(vomit\w*|throw\w* up|diarrh\w*|poop\w*|stool\w*|constipat\w*|appetite|not eating|won'?t eat|stopped eating|gas|fart\w*|stomach|tummy|pancrea\w*|hairballs?|ibd|inflammatory bowel|colitis|gastr\w*)"),
    ("urinary & kidney", r"\b(pee\w*|urin\w*|bladder|kidneys?|renal|litter ?box|crystals|uti)"),
    ("mobility & joints", r"\b(limp\w*|joints?|arthritis|hips?|knees?|acl|ccl|patella\w*|paraly\w*|wobbl\w*|stiff\w*|back legs?|front legs?|spine|ivdd|lame\w*|walk\w* (?:funny|weird|strange))"),
    ("teeth & mouth", r"\b(teeth|tooth|dental|gums?|bad breath|mouth|drool\w*|tartar|plaque)"),
    ("breathing & heart", r"\b(cough\w*|sneez\w*|breath\w*|wheez\w*|pant\w*|nose|respirat\w*|heart\w*|murmur|copd|laryn\w*|boas|brachycephal\w*|trache\w*|dcm|cardiomyopath\w*)"),
    ("lumps & cancer", r"\b(lumps?|bumps?|(?<!muscle )mass|tumou?rs?|cancer\w*|cysts?|growths?|lymphoma|\w*sarcoma|carcinoma|melanoma|mast cells?|swell\w*|swollen)"),
    ("hormones", r"\b(diabet\w*|insulin|glucose|thyroid\w*|cushing\w*|addison\w*|hormon\w*)"),
    ("spay, neuter & breeding", r"\b(spay\w*|neuter\w*|castrat\w*|in heat|heat cycle|pregnan\w*|giving birth|labou?r|whelp\w*|mating|kapon|litter of|a litter|her litter)"),
    ("feeding & weight", r"\b(food|feed\w*|diet\w*|eat\w*|treats|(?:dog|cat|a|the) treat|jerky|kibble|raw|home ?made|home ?cooked|meals?|weight|fat|obes\w*|thin|calorie\w*|milk|bones?|chews?|supplement\w*|water|drink\w*|vitamin\w*|protein|carb\w*|fib(?:er|re)"
                         r"|corn|rice|chicken|beef|fish|canned|biscuits?|fruits?|vegetables?|veggies|peanut butter|cheese|eggs?|bread|apples?|bananas?|omega\w*|fish oils?)"),
    ("senior pets", r"\b(senior|elderly|aging|ageing|dementia|cognitive|cds|old(?:er)? (?:dog|cat)|1\d ?(?:years?|yrs?)(?: old)?|dog years|cat years|how old|old for an?|life ?span|life expectancy)"),
    ("behaviour & training", r"\b(behaviou?r\w*|train\w*|bark\w*|bit(?:e|es|ing)|aggress\w*|anxi\w*|fear\w*|scared|stress\w*|potty|house ?train\w*|crate|leash|jump\w*|meow\w*|yowl\w*|spray\w*|marking|hyper\w*|reactiv\w*|excit\w*|sleep\w*|lick\w*|hid(?:e|es|ing))"),
    ("grooming", r"\b(groom\w*|baths?|bathe|bathing|shampoo|nails?|claws?|brush\w*|haircut|trim\w*)"),
    ("breeds", r"\b(breeds?|husky|shih tzu|pug|bulldog|labrador|golden retriever|chihuahua|poodle|persian|siamese|maine coon|aspin|puspin)"),
    ("medicine & vet visits", r"\b(medic\w*|meds|pills?|antibiotics?|antihistamin\w*|cbd|librela|solensia|vets?|veterinar\w*|surgery|anesth\w*|x-?rays?|blood (?:test|work)|insurance|costs?)"),
    ("puppies & kittens", r"\b(pupp\w*|kittens?|new (?:dog|cat)|adopt\w*)"),
    ("exercise & activity", r"\b(exercis\w*|walks?|walking|hik\w*|swim\w*|run(?:ning)?|jog\w*|agility|play ?time)"),
    ("home, travel & products", r"\b(collars?|harness\w*|beds?|diapers?|humidifier|toys?|travel\w*|flights?|car rides?|boarding|kennel|products?|brands?|recommend\w*)"),
]
TOPICS = [(name, R(p + r"\b")) for name, p in TOPICS]   # whole words: "treat" isn't "treatment", "ear" isn't "earlier"


def topic_of(text):
    return next((name for name, rx in TOPICS if rx.search(text)), "other")


def words(t):
    return re.findall(r"[a-zà-ÿ']+", t.lower())


def not_english(t):
    letters = [c for c in t if c.isalpha()]
    if letters and sum(not c.isascii() for c in letters) > 0.2 * len(letters):
        return True
    w = words(t)
    foreign, english = sum(x in FOREIGN for x in w), sum(x in EN for x in w)
    return foreign >= 2 and foreign >= english


def lang_of(t):
    return "tl" if any(x in TAGALOG for x in words(t)) else "en"


def other_animal(t):
    t = NOT_ANIMAL.sub(" ", t)
    return bool(MY_OTHER.search(t)) or (bool(OTHER.search(t)) and not DOGCAT.search(t))


def drop_reason(t, source):
    if REDACTED.search(t): return "redacted"
    if WRITING.search(t): return "writing request"
    if source != "team" and not_english(t): return "not English"
    if len(t.split()) > MAX_WORDS: return "very long"
    if other_animal(t): return "other animals"
    if CLINICAL.search(t): return "vet/clinical"
    if source == "lotte" and BEHAVIOUR.search(t) and not HEALTH.search(t): return "pure behaviour"
    return None


def kind_of(t):
    n = len(t.split())
    if META.search(t) or YESNO.search(t) or (CHAT.search(t) and n <= 8 and not HEALTH.search(t)) or (THANKS.search(t) and "?" not in t):
        return "chat"
    if FOLLOW_ANY.search(t) or (FOLLOW_START.search(t) and not ANIMAL.search(t) and n <= 15) \
            or (ANSWER_START.search(t) and "?" not in t) \
            or (n <= 12 and DEICTIC.search(t) and not ANIMAL.search(t) and not BODY.search(t) and not MINE.search(t)) \
            or (n <= 3 and "?" not in t and not ANIMAL.search(t) and not ASKS.search(t)):   # a fragment: "Three days", "Files"
        return "follow-up"
    return "question"


def norm(t):
    return " ".join(words(t))


# ---------------------------------------------------------------- the sources
def gather():
    import pandas as pd
    rows = []
    for r in (json.loads(l) for l in open(HERE / "data" / "written_answers.jsonl", encoding="utf-8")):
        rows.append({"source": "team", "ref": r["key"], "text": r["question"]})
    for i, r in enumerate(json.load(open(RAW / "brb" / "brbc_dataset.json", encoding="utf-8"))):
        rows.append({"source": "brb", "ref": f"row {i}", "text": r["question"]})
    lotte = RAW / "lotte"
    for kind in ["forum", "search"]:
        for r in (json.loads(l) for l in open(lotte / f"lifestyle__dev_qas.{kind}.jsonl", encoding="utf-8")):
            if all(p < LOTTE_PETS_BELOW for p in r["answer_pids"]):
                row = {"source": "lotte", "ref": f"lifestyle dev {kind} qid {r['qid']}", "text": r["query"]}
                if r.get("url"): row["url"] = r["url"]
                rows.append(row)
    df = pd.read_parquet(RAW / "phs" / "data__train-00000-of-00001.parquet")
    for i, r in df.iterrows():
        if r["record_type"] == "Owner Observation":
            rows.append({"source": "phs", "ref": f"row {i} ({r['condition']})", "text": r["text"]})
    for r in rows:
        r["text"] = " ".join(r["text"].split())
    return rows


def test_questions():
    """Every question of the tests the plan uses (A6), so nothing close to one is used elsewhere."""
    qs = []
    for f in ["retrieval_eval.jsonl", "heldout_eval.jsonl", "regression_eval.jsonl", "sprint_eval.jsonl"]:
        for r in (json.loads(l) for l in open(HERE / "data" / f, encoding="utf-8") if l.strip()):
            qs += r["turns"]
    for r in (json.loads(l) for l in open(HERE / "data" / "test.jsonl", encoding="utf-8") if l.strip()):
        qs += [m["content"] for m in r["messages"] if m["role"] == "user"]
    for r in (json.loads(l) for l in open(HERE / "results" / "pets" / "pets-full-final.jsonl", encoding="utf-8")):
        qs.append(next(m["content"] for m in reversed(r["messages"]) if m["role"] == "user"))
    taglish = OUT / "taglish_test.csv"   # the Taglish test, written outside the team (data/a2/README.md)
    if taglish.exists():
        with open(taglish, encoding="utf-8-sig", newline="") as f:
            qs += [r["question"] for r in csv.DictReader(f) if r.get("question", "").strip()]
    return sorted(set(" ".join(q.split()) for q in qs))


def english(texts):
    """The app's Taglish-to-English step (withEnglish, src/lib/knowledge.js), so questions are compared as search sees them."""
    out = subprocess.run(["node", str(HERE.parent / "scripts" / "with-english.mjs")], input=json.dumps(texts), capture_output=True,
                         text=True, encoding="utf-8", check=True, cwd=HERE.parent)
    return json.loads(out.stdout)


# ---------------------------------------------------------------- building
def build():
    os.environ.setdefault("HF_HUB_OFFLINE", "1")   # the search model is already on this PC
    from sentence_transformers import SentenceTransformer
    rows = gather()
    for i, r in enumerate(rows):
        r["id"] = f"a2-{i:05d}"
        r["dropped"] = drop_reason(r["text"], r["source"])
        r["kind"] = None if r["dropped"] else kind_of(r["text"])
        if not r["dropped"]:
            r["lang"] = lang_of(r["text"])
    # same words: the first one is kept (team first, then Big Red Bark, LoTTE, Pet Health Symptoms)
    seen = set()
    for r in rows:
        if r["dropped"]: continue
        k = norm(r["text"])
        if k in seen: r["dropped"] = "duplicate"
        seen.add(k)
    model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
    embed = lambda texts: model.encode(english(texts), batch_size=128, normalize_embeddings=True, show_progress_bar=False)
    qs = [r for r in rows if not r["dropped"] and r["kind"] == "question"]
    emb = embed([r["text"] for r in qs])
    tests = test_questions()
    sims = emb @ embed(tests).T
    for r, row in zip(qs, sims):
        j = int(row.argmax())
        r["nearest_test"] = round(float(row[j]), 3)
        if row[j] >= NEAR_TEST:
            r["dropped"], r["close_to"] = "close to a test question", tests[j]
    # same meaning: a question within NEAR_DUPLICATE of one already kept is a duplicate
    kept_idx = []
    for i, r in enumerate(qs):
        if r["dropped"]: continue
        if kept_idx:
            s = emb[kept_idx] @ emb[i]
            j = int(s.argmax())
            if s[j] >= NEAR_DUPLICATE:
                r["dropped"], r["same_as"] = "duplicate", qs[kept_idx[j]]["text"]
                continue
        kept_idx.append(i)
    for r in rows:
        if not r["dropped"]:
            r["topic"] = topic_of(r["text"])
    screen = pick_test(rows)
    # nothing close to one of the final 100 is used elsewhere either
    test = [r for r in rows if r.get("test_real")]
    if LOCK.exists():
        locked = json.loads(LOCK.read_text(encoding="utf-8"))["questions"]
        if sorted((r["id"], r["text"]) for r in test) != sorted((q["id"], q["text"]) for q in locked):
            raise SystemExit(f"The new test is locked ({LOCK.name}), but this build draws a different 100. "
                             "questions.jsonl, test_real_100.jsonl and report.json were not written; test_screen.csv shows the new draw.")
    test_emb = embed([r["text"] for r in test])
    for r, e in zip(qs, emb):
        if r["dropped"] or r.get("test_real"): continue
        s = test_emb @ e
        j = int(s.argmax())
        if s[j] >= NEAR_TEST:
            r["dropped"], r["close_to"] = "close to the new test", test[j]["text"]
    report(rows, tests, screen)


def effective_mark(m):
    """The mark that counts: the team's if there is one, else Claude's. The team writes keep / replace, or (user's
    decision 2026-11-28) agree / disagree with Claude's mark: disagree turns keep into replace and replace into keep."""
    team, claude = (m.get("team_mark") or "").strip().lower(), (m.get("claude_mark") or "").strip().lower()
    if team == "agree":
        return claude
    if team == "disagree":
        return "keep" if claude == "replace" else "replace"
    return team or claude


def pick_test(rows):
    """The real questions in one random order (seed 2026), taken in that order unless marked "replace" (the team's
    mark if there is one, else Claude's), until 100 are in. Marks are kept in data/a2/test_screen.csv between runs."""
    marks = {}
    if SCREEN.exists():
        with open(SCREEN, encoding="utf-8-sig", newline="") as f:
            marks = {r["id"]: r for r in csv.DictReader(f)}
    real = sorted((r for r in rows if not r["dropped"] and r["kind"] == "question" and r["source"] in ("brb", "lotte")), key=lambda r: r["id"])
    random.Random(SEED).shuffle(real)
    sheet, n_in, spares = [], 0, 0
    for order, r in enumerate(real, 1):
        m = marks.get(r["id"], {})
        mark = effective_mark(m)
        take = n_in < TEST_SIZE and mark != "replace"
        if take:
            n_in += 1
            r["test_real"] = True
        elif n_in >= TEST_SIZE:
            spares += 1
            if spares > SPARES: break
        sheet.append({"order": order, "id": r["id"], "source": r["source"], "ref": r["ref"], "url": r.get("url", ""), "text": r["text"],
                      "in_test": "yes" if take else "no", **{k: m.get(k, "") for k in ["claude_mark", "claude_reason", "team_mark", "checked_by", "team_note"]}})
    with open(SCREEN, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SCREEN_COLS)
        w.writeheader()
        w.writerows(sheet)
    return sheet


def report(rows, tests, screen):
    OUT.mkdir(parents=True, exist_ok=True)
    keys = ["id", "source", "ref", "url", "text", "lang", "dropped", "kind", "topic", "test_real", "nearest_test", "close_to", "same_as"]
    with open(OUT / "questions.jsonl", "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps({k: r[k] for k in keys if r.get(k) is not None}, ensure_ascii=False) + "\n")
    test = [r for r in rows if r.get("test_real")]
    with open(OUT / "test_real_100.jsonl", "w", encoding="utf-8") as f:
        for r in test:
            f.write(json.dumps({k: r[k] for k in ["id", "source", "ref", "url", "text", "topic"] if r.get(k)}, ensure_ascii=False) + "\n")
    per = {}
    for s in ["team", "brb", "lotte", "phs"]:
        rs = [r for r in rows if r["source"] == s]
        kept = [r for r in rs if not r["dropped"]]
        per[s] = {"gathered": len(rs), "dropped": dict(Counter(r["dropped"] for r in rs if r["dropped"]).most_common()),
                  "kept": dict(Counter(r["kind"] for r in kept)), "newTest": sum(1 for r in rs if r.get("test_real"))}
    pool = [r for r in rows if not r["dropped"] and r["kind"] == "question" and not r.get("test_real")]
    real_pool = [r for r in pool if r["source"] in ("brb", "lotte")]
    taglish = [r for r in rows if r["source"] == "team" and r.get("lang") == "tl"]
    mix = lambda rs: {t: {"count": n, "pct": round(100 * n / len(rs), 1)} for t, n in Counter(r["topic"] for r in rs).most_common()}
    eff = effective_mark
    last = max(int(m["order"]) for m in screen if m["in_test"] == "yes")
    walked = [m for m in screen if int(m["order"]) <= last]
    in_test = [m for m in walked if m["in_test"] == "yes"]
    screening = {
        "walked": len(walked), "inTest": len(in_test),
        "inTestMarkedByClaude": sum(1 for m in in_test if m["claude_mark"]),
        "inTestConfirmedByTeam": sum(1 for m in in_test if m["team_mark"] and m["checked_by"]),
        "replaced": sum(1 for m in walked if eff(m) == "replace"),
        "replacedWhy": dict(Counter((m["team_note"] if m["team_mark"].strip().lower() not in ("", "agree") else m["claude_reason"]) or "?" for m in walked if eff(m) == "replace").most_common()),
        "teamAgreed": sum(1 for m in walked if m["team_mark"].strip().lower() == "agree"),
        "teamDisagreed": sum(1 for m in walked if m["team_mark"].strip().lower() == "disagree"),
        "sourcesInTest": dict(Counter(m["source"] for m in in_test)),
    }
    corrected, correction = corrected_mix(real_pool)
    rng = random.Random(SEED)
    samples = {}
    for reason in sorted({r["dropped"] for r in rows if r["dropped"]}):
        rs = [r for r in rows if r["dropped"] == reason]
        samples[reason] = [r["text"][:160] for r in rng.sample(rs, min(15, len(rs)))]
    for kind in ["follow-up", "chat"]:
        rs = [r for r in rows if not r["dropped"] and r["kind"] == kind]
        samples[f"kept as {kind}"] = [r["text"][:160] for r in rng.sample(rs, min(15, len(rs)))]
    out = {
        "made": "2026-11-27", "testQuestionsCompared": len(tests),
        "perSource": per,
        "teamTaglish": {"tagged": len(taglish), "dropped": dict(Counter(r["dropped"] for r in taglish if r["dropped"])),
                        "keptQuestions": sum(1 for r in taglish if not r["dropped"] and r["kind"] == "question")},
        "questionsLeft": {"all": len(pool), "real (Big Red Bark + LoTTE)": len(real_pool), "newTest": len(test)},
        "newTestScreening": screening,
        "topicMixReal": mix(real_pool), "topicMixRealCorrected": corrected, "topicCorrection": correction,
        "topicMixAll": mix(pool), "topicMixNewTest": mix(test),
        "samples": samples,
    }
    (OUT / "report.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({k: out[k] for k in ["perSource", "teamTaglish", "questionsLeft", "newTestScreening"]}, indent=1))
    print("topic mix (real questions left):", json.dumps({t: v["count"] for t, v in out["topicMixReal"].items()}))
    if corrected:
        print("corrected (B2 uses this):", json.dumps({t: v["count"] for t, v in corrected.items()}))


def corrected_mix(real_pool):
    """The topic mix with the word rules' misses put back (user's decision 2026-11-27; B2 uses it). The word rules leave
    many real topics untagged ("other"), and adding words only fixed the sample they came from. So a random sample of
    the untagged real questions is graded by hand (data/a2/topic_check.csv), and each topic's count becomes
    word-rule count + untagged × (share of the graded sample with that topic). The rest of the untagged are estimated
    to have no real topic (vet-level, follow-ups, chat, off-topic). With 150 graded, a topic seen k times adds about
    k × 15 questions, so small topics are rough."""
    check = OUT / "topic_check.csv"
    if not check.exists():
        return None, None
    with open(check, encoding="utf-8-sig", newline="") as f:
        graded = list(csv.DictReader(f))
    n = len(graded)
    untagged = sum(1 for r in real_pool if r["topic"] == "other")
    found = Counter(g["topic_it_would_have"] for g in graded if g["real_topic"] == "yes")
    rules = Counter(r["topic"] for r in real_pool if r["topic"] != "other")
    est = {t: rules.get(t, 0) + untagged * found.get(t, 0) / n for t in set(rules) | set(found)}
    with_topic = sum(est.values())
    no_topic = untagged * (n - sum(found.values())) / n
    corrected = {t: {"count": round(v), "wordRules": rules.get(t, 0), "addedFromSample": round(v - rules.get(t, 0)), "seenInSample": found.get(t, 0),
                     "pctOfAll": round(100 * v / len(real_pool), 1), "pctOfWithTopic": round(100 * v / with_topic, 1)}
                 for t, v in sorted(est.items(), key=lambda kv: -kv[1])}
    corrected["(no real topic, estimated)"] = {"count": round(no_topic), "pctOfAll": round(100 * no_topic / len(real_pool), 1)}
    return corrected, {"graded": n, "gradedWithTopic": sum(found.values()), "untaggedRealQuestions": untagged,
                       "estimatedUntaggedWithTopic": round(untagged * sum(found.values()) / n),
                       "method": "count = word-rule count + untagged x (share of the hand-graded sample of untagged questions with that topic); "
                                 "data/a2/topic_check.csv, a2_questions.py corrected_mix"}


if __name__ == "__main__":
    {"fetch": fetch, "build": build}[sys.argv[1]]()
