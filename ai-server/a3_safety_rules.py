"""A3: a DRAFT of the rules for tagging cautious instructions with the safety credit, and a preview of what they would
tag. For the user to check once (docs/a3/safety-credit-rules.md). Nothing is tagged in the library.

    python ai-server/a3_safety_rules.py   → docs/a3/safety-rule-preview.csv, and agreement with T1's reviewed rows

The credit: "Safety advice: FurFriends team (our own cautious guidance, not from the source and not vet-reviewed)".
User's rule (2026-11-29): it covers only cautious instructions (go now, see or call your vet, call ahead, bring the
label or pack, don't give or do something), never facts or numbers; stricter timings stay under it.

A line is tagged when all of these hold:
1. It is on the A3 flagged sheet (the check didn't find it on its credited page), no person has found it on the
   page (a review note such as "matches the page"), and no person chose a source fix, rewording or removal for it.
   A cautious line a page does say takes that page's credit.
2. It is an instruction: it starts with an instruction word, after an optional lead-in ("If ...,", "For ...,",
   "Otherwise,", "...:"), or says "should (not)".
3. Its action is one of the five kinds in RULES.
4. It states no fact: no number except an hours timing ("within 24 hours", "24-hour clinic"), no %, dose or unit,
   and no reason clause that carries a health fact ("because", "since", "can cause", "may", "means", "is a sign").
"""
import csv
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

LEADS = re.compile(r"^(if|when|while|on the way|otherwise|still|also|then|for|until|after|before)\b", re.I)
VERBS = (r"(?:(?:also|then|still|and) )?(?:go|see|call|phone|ask|contact|take|bring|tell|keep|wear|avoid|don'?t|"
         r"do not|never|get|rush|seek|rinse|wash|stop|move|leave|check)\b")
RULES = [
    ("go now", re.compile(r"\b(go|take \w+( \w+)? (in|to)|rush|get (care|help|treatment)|seek (care|help))\b.{0,80}"
                          r"\b(now|right away|immediately|straight away|promptly|as soon as possible|today)\b|^go now\b|"
                          r"\b(don'?t|do not|should not|shouldn'?t) wait\b", re.I)),
    ("see or call your vet", re.compile(r"\b(see|call|ask|contact|phone|check with|go to) (your|a|the|the nearest) "
                                        r"(vet|veterinarian|veterinary|clinic|doctor|health worker|24-hour)", re.I)),
    ("call ahead", re.compile(r"\b(call|phone|tell) (the clinic|the vet|your vet|the hospital)\b.{0,80}"
                              r"\b(ahead|ready|prepare)\b|\bcall ahead\b", re.I)),
    ("bring the label or pack", re.compile(r"\bbring (the |any |a |its )?(product )?(label|pack|packet|wrapper|container|"
                                           r"bottle|box|plant|flower|photo|sample|medicine)", re.I)),
    ("don't give or do", re.compile(r"^(also |then )?(don'?t|do not|never|avoid)\b|\b(wear gloves|avoid contact|"
                                    r"keep (him|her|them|your \w+) away)\b|\bshould not\b", re.I)),
]
NUMBER_OK = re.compile(r"\b(within|for|after|in) \d+ hours?\b|\b24-hour\b|\b\d+ hours?\b", re.I)
FACT = re.compile(r"\d|%|\bmg\b|\bml\b|\bkg\b|\b(because(?! of cost)|since|can cause|may|might|means|is a sign|are a sign)\b", re.I)
PAGE_SAYS = re.compile(r"\b(matches|page says|page:|page warns|page lists)", re.I)


def body_of(text):
    """The instruction part: after a "...:" lead-in, or after the last comma of an "If/For/When ..." lead-in."""
    if ": " in text:
        text = text.split(": ", 1)[1]
    if LEADS.match(text):
        for part in reversed(text.split(", ")[1:]):
            if re.match(VERBS, part, re.I):
                return part
    return text


def classify(line):
    text = line.strip()
    body = body_of(text)
    if not (re.match(VERBS, body, re.I) or re.search(r"\bshould( not)?\b", text, re.I)):
        return None, "not an instruction"
    if FACT.search(NUMBER_OK.sub("", text)):
        return None, "states a fact or number"
    kinds = [name for name, rx in RULES if rx.search(body) or rx.search(text)]
    return (kinds[0], "") if kinds else (None, "instruction of another kind")


def main():
    flagged = list(csv.DictReader((ROOT / "docs/a3/source-check-flagged.csv").open(encoding="utf-8-sig")))
    review = list(csv.DictReader((ROOT / "docs/a3/review-risk-1-2.csv").open(encoding="utf-8-sig")))
    calib = list(csv.DictReader((ROOT / "docs/a3/calibration-risk-3.csv").open(encoding="utf-8-sig")))
    safety_note = re.compile(r"app (safety|wording)|general safety|24 hours is stricter", re.I)
    page_says = {r["row"] for r in review + calib if PAGE_SAYS.search(r["note"]) and not safety_note.search(r["note"])
                 and r["decision"] != "keep (safety credit)" and not r["note"].startswith("teacher right")}
    sourced = {r["row"] for r in review + calib if r["decision"] in ("fix credit", "reword to match source", "remove")}
    out = []
    for r in flagged:
        kind, why = classify(r["line"])
        if kind and r["row"] in page_says:
            kind, why = None, "a person found it on the page (keeps the page's credit)"
        elif kind and r["row"] in sourced:
            kind, why = None, "a person chose a source fix for it (docs/a3/a3-todo.md)"
        out.append({"row": r["row"], "risk": r["risk"], "passage_ids": r["passage_ids"], "line": r["line"],
                    "would_tag": "yes" if kind else "no", "kind": kind or "", "why_not": why})
    with (ROOT / "docs/a3/safety-rule-preview.csv").open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
        w.writeheader()
        w.writerows(out)
    print("flagged sheet rows:", len(out), "would tag:", sum(o["would_tag"] == "yes" for o in out),
          dict(Counter(o["kind"] for o in out if o["kind"])))
    print("by risk:", dict(sorted(Counter((o["risk"][0], o["would_tag"]) for o in out).items())))

    # Agreement with T1's reviewed rows: did T1 put the line under the safety credit?
    tag = {o["row"]: o["would_tag"] == "yes" for o in out}
    truth = {r["row"]: (r["decision"] == "keep" and bool(safety_note.search(r["note"])), r) for r in review}
    truth.update({r["row"]: (r["decision"] == "keep (safety credit)", r) for r in calib})
    tp = [k for k, (t, _) in truth.items() if t and tag.get(k)]
    fn = [k for k, (t, _) in truth.items() if t and not tag.get(k)]
    fp = [k for k, (t, _) in truth.items() if not t and tag.get(k)]
    print(f"\nagainst T1's {len(truth)} reviewed rows: T1's safety lines tagged {len(tp)} of {len(tp) + len(fn)}; "
          f"other reviewed lines tagged {len(fp)} of {len(truth) - len(tp) - len(fn)}")
    for k in fn:
        print(f"  missed {k}: {truth[k][1]['line']}  [{classify(truth[k][1]['line'])[1]}]")
    print("  other lines tagged, by T1's decision:", dict(Counter(
        truth[k][1]["decision"] + (" (with a note)" if truth[k][1]["note"] else " (no note)") for k in fp)))
    for k in fp:
        if truth[k][1]["decision"] != "keep" or truth[k][1]["note"]:
            print(f"  tagged {k}: {truth[k][1]['line']}  [{truth[k][1]['decision']}: {truth[k][1]['note']}]")


if __name__ == "__main__":
    main()
