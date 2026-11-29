"""A3: the passage edits from docs/a3/a3-todo.md and the user's decisions of 2026-11-29, drafted as a before/after
sheet, one row per change, every row "needs check". Nothing is applied to the library.

    python ai-server/a3_edit_drafts.py   → docs/a3/passage-edits-draft.csv

"before" comes from the library as it is (public/knowledge/index.json, via scripts/library-dump.mjs) and the review
sheet; "after" is written here. Every credit fix credits one line, not the passage: the
passage's credit stays for its other lines. `credit_change` says how many other lines the A3 check found on the
current page; when none, the passage's own credit needs a look too. The library holds one credit per passage today,
so line credits and the safety credit both need a change in the app's data and display before they can be applied.
"""
import csv
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAFETY = "Safety advice: FurFriends team (our own cautious guidance, not from the source and not vet-reviewed)"
FOUND = {"exact", "close", "reworded", "same_meaning"}

lib = {e["id"]: e for e in json.loads(subprocess.run(["node", str(ROOT / "scripts/library-dump.mjs")], capture_output=True,
                                                     check=True, cwd=ROOT).stdout.decode("utf8"))}
sheet = {r["row"]: r for r in csv.DictReader((ROOT / "docs/a3/review-risk-1-2.csv").open(encoding="utf-8-sig"))}
checked = json.loads((ROOT / "ai-server/results/a3/source-check.json").read_text("utf8"))["rows"]

IRR = ("IRR of RA 9482 (AO No. 01 s. 2008)", "https://dev.lawyerly.ph/laws/56761")
RA9482 = ("Republic Act No. 9482", "https://lawphil.net/statutes/repacts/ra2007/ra_9482_2007.html")
EO84 = ("Executive Order No. 84 (1999)", "https://lawphil.net/executive/execord/eo1999/eo_84_1999.html")
WSAVA = ("WSAVA 2024 Guidelines for the Vaccination of Dogs and Cats", "https://wsava.org/wp-content/uploads/2024/04/WSAVA-Vaccination-guidelines-2024.pdf")
DOH = ("DOH Bicol CHD", "https://bicol.doh.gov.ph/news-releases/doh-bicol-chd-urges-immediate-treatment-after-animal-bites-scratches-responsible-pet-ownership-key-to-rabies-prevention/")
INQ = ("DOH data reported by Inquirer (15 March 2025)", "https://newsinfo.inquirer.net/2044154/rabies-cases-in-ph-almost-doubled-between-2020-and-2024")
PDSA = ("PDSA, Ticks on dogs", "https://www.pdsa.org.uk/pet-help-and-advice/pet-health-hub/conditions/ticks-on-dogs")
ASPCA = ("ASPCA, Dog Nutrition Tips", "https://www.aspca.org/pet-care/dog-care/dog-nutrition-tips")
MERCK_HH = ("Merck Veterinary Manual (pet owner)", "https://www.merckvetmanual.com/special-pet-topics/poisoning/household-hazards")
MERCK_ROD = ("Merck Veterinary Manual (pet owner)", "https://www.merckvetmanual.com/special-pet-topics/poisoning/rodenticide-poisoning")

# (review row, kind, after line or None to keep / "" to remove, new credit or None, source quote, waiting on, note)
CHANGES = [
    ("s002", "credit fix", None, IRR, "The Rabies Awareness Month (March) and the World Rabies Day (28th of September) shall be observed nationwide.", "", "dev.lawyerly.ph is a private copy of the IRR; an official copy would be better"),
    ("s003", "reword + credit fix", "RA 9482 bans electrocution as a way of putting dogs down.", RA9482, "Sec. 7 (9): \"Prohibit the use of electrocution as a euthanasia procedure.\"", "", "user's decision: say it's banned as a way of putting dogs down"),
    ("s004", "credit fix", None, EO84, "Sec. 1: \"a mass immunization of dogs in key areas nationwide and that the vaccines shall be provided for free to the public\"", "", ""),
    ("s006", "reword + credit fix", "The implementing rules of RA 9482 (AO No. 01 s. 2008) say registration must be renewed every year.", IRR, "Rule 5 (b) 1: \"The pet owner shall renew the registration of their dogs ... annually.\"", "", "the name changed to the library's name for the IRR (\"AO No. 01 s. 2008\") so both match"),
    ("s007", "credit fix", None, RA9482, "Sec. 7 (5): \"Ensure the enforcement of Section 6 of Republic Act No. 8485\"", "", ""),
    ("s011", "credit fix", None, IRR, "Rule 7 (1).1: \"The LGUs shall register and vaccinate all dogs in their jurisdiction annually.\"", "", "keep WSAVA 2024 for the 1- or 3-year part; the IRR is about dogs"),
    ("s021", "remove", "", None, "", "", "user's decision: remove unless a puppy source is found. None found (2026-11-29): WSAVA's treat handout and UC Davis give 10% for dogs in general, and WSAVA's table assumes an adult dog"),
    ("s035", "credit fix", None, WSAVA, "\"revaccinate 'low risk' cats at 3 years of age and then no more frequently than every 3 years\"", "", ""),
    ("s041", "credit fix", None, DOH, "to check", "the DOH Bicol page saved by hand", "if the page doesn't say it, back to the review"),
    ("s042", "credit fix", None, INQ, "to check", "the Inquirer page saved by hand", "if the page doesn't say it, back to the review"),
    ("s057", "credit fix", None, DOH, "to check", "the DOH Bicol page saved by hand", "if the page doesn't say it, back to the review"),
    ("s095", "reword + credit fix", "See your vet if it gets red or swollen, or if he seems unwell in the weeks after.", PDSA,
     "\"you notice redness, swelling, or signs of infection, contact your vet for advice. It's also important to contact your vet for advice if your dog seems unwell after having a tick.\"", "",
     "\"many ticks\" moves to its own line under the safety credit (next row); PDSA is a new source"),
    ("s095", "new line, safety tag", "If your dog has many ticks, see your vet.", "SAFETY", "", "", "user's decision: \"many ticks\" under the safety credit; goes right after the line above"),
    ("s109", "credit fix", None, ASPCA, "\"consult your pet's vet before starting on a weight loss program\"", "the held q0c19b6 credit fix", "apply together with the rest of the q0c19b6 fix (docs/animal-tags/credit-check.md on ai-evidence-check); ASPCA is a new source here"),
    ("s112", "reword + credit fix", "Flush chemicals out with lots of water first.", MERCK_HH, "\"Skin or eye exposures should be managed by flushing with large amounts of water or saline.\"", "", "split: the second half becomes its own line (next row)"),
    ("s112", "new line, safety tag", "Never pull out an object stuck in the eye.", "SAFETY", "", "", "no page found says it; it is a cautious \"don't do\" instruction, so it fits the safety credit's rule (proposed, not decided)"),
    ("s135", "credit fix", None, MERCK_ROD, "\"Vomiting blood and bloody diarrhea may develop.\" (vitamin D rodenticides)", "", "keep the human-drugs page for the pain-reliever part"),
    ("s161", "reword + credit fix", "Ask your vet about your cat's regular anti-rabies shots, and treat any cat bite or scratch seriously.", WSAVA,
     "\"In regions where rabies is endemic, the VGG recommends that all cats should be vaccinated against rabies\"", "", "user's decision: \"yearly\" → \"regular\"; WHO (credited now) covers bites and scratches spreading rabies; check the DOH Bicol page too once saved"),
    ("s019", "reword", "Vaccines: kitten shots start at 2 to 3 months old, and kittens visit the vet every 3 to 4 weeks until about 6 months old for shots and parasite treatment.", None,
     "\"beginning at 2 to 3 months old\"; \"Kittens need to visit the vet every 3 to 4 weeks until they're about 6 months old to receive shots and parasite treatment.\"", "", ""),
    ("s020", "reword", "In the early stage of infection, common signs include:", None, "\"In the early stage of infection, common signs include:\"", "", "drops \"1 to 3 weeks after a bite\" (not on the page)"),
    ("s039", "reword", "In one study, X-rays showed signs of joint disease (DJD) in 90 percent of cats over the age of 12.", None,
     "\"the X-rays revealed that 90 percent of cats over the age of 12 showed evidence of DJD\"", "", ""),
    ("s100", "reword", "Sudden trouble breathing, pale gums, collapse or dark bloody or coffee-colored urine is an emergency.", None,
     "\"a sudden onset of labored breathing, pale gums, and dark bloody or coffee-colored urine\"", "", ""),
    ("s102", "reword", "Ask your vet for a preventive; the dose is based on your dog's weight, not age.", None,
     "\"The dosage of a heartworm medication is based on body weight, not age.\"", "", ""),
    ("s125", "reword", "Signs usually clear within 12 to 48 hours. Still, call your vet or the nearest 24-hour clinic now and take him in.", None,
     "\"Signs generally resolve within 12 to 48 hours.\" (macadamia nuts)", "", "split into two sentences; the second gets the safety credit (next row)"),
    ("s125", "safety tag", "(the second sentence above)", "SAFETY", "", "", "\"call your vet or the nearest 24-hour clinic now\" is not on the page"),
    ("s012", "remove", "", None, "", "", "AAHA defines senior as \"the last 25% of estimated lifespan through end of life\", not an age"),
]
SAFETY_KEPT = ["s001", "s009", "s014", "s015", "s022", "s030", "s031", "s036", "s037", "s038", "s040", "s058", "s059",
               "s062", "s063", "s066", "s067", "s111"]
for row in SAFETY_KEPT:
    CHANGES.append((row, "safety tag", None, "SAFETY", "", "", sheet[row]["note"]))


def others_found(pid, line):
    """Other lines of this passage that the A3 check found on its current page."""
    return sum(1 for r in checked if r["id"] == pid and r["line"] != line and r["result"] in FOUND)


out = []
for n, (row, kind, after, credit, quote, wait, note) in enumerate(CHANGES, 1):
    s = sheet[row]
    ids = [i.strip() for i in s["passage_ids"].split(";")]
    first = lib[ids[0]]
    assert s["line"].strip() in first["a"].replace("\n", " ") or s["line"].strip() in first["a"], (row, s["line"])
    before_credit = f"{first['src']} | {first['url']}"
    if credit == "SAFETY":
        after_credit, change = SAFETY, "safety credit on this line (added next to the passage's source)"
    elif credit:
        after_credit = f"{credit[0]} | {credit[1]}"
        found = others_found(ids[0], s["line"])
        change = ("credit this line to the new source; the passage's credit stays for its other lines "
                  f"({found} other line(s) found on the current page)" if found else
                  "credit this line to the new source; no other line of the passage was found on its current page "
                  "either, so the passage's own credit needs a look too")
    else:
        after_credit, change = before_credit, "none"
    after_line = s["line"] if after is None else ("(line removed)" if after == "" else after)
    out.append({"change": f"e{n:02d}", "review_row": row, "kind": kind, "passage_ids": s["passage_ids"],
                "line_no": next((r["line_no"] for r in checked if r["id"] == ids[0] and r["line"] == s["line"]), ""), "before_line": s["line"], "after_line": after_line,
                "before_credit": before_credit, "after_credit": after_credit, "credit_change": change,
                "source_quote": quote, "waiting_on": wait, "status": "needs check", "note": note,
                "checked_by": "", "check_note": ""})

dest = ROOT / "docs/a3/passage-edits-draft.csv"
with dest.open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
    w.writeheader()
    w.writerows(out)
from collections import Counter
print(len(out), "changes:", dict(Counter(r["kind"] for r in out)))
print("credit:", dict(Counter(r["credit_change"].split(" (")[0] for r in out)))
