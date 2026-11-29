"""A3 source check: is every line of a library passage on the page it credits?

Nothing in the library is changed. For each passage with an outside credited page (its `url`), the page is fetched
once, its text taken out (HTML, or PDF), and each line of the passage looked for in it, allowing small wording
differences. Only the lines that aren't found go on the review sheet.

    python ai-server/source_check.py fetch   # downloads each credited page once into results/a3/cache/ (not kept in git)
    python ai-server/source_check.py check   # offline: results/a3/source-check.json and docs/a3/source-check-flagged.csv

How a line is matched:
- A passage's text (`a`) is split into its lines, and a line with several sentences into sentences. List markers
  ("- ", "1. ") are taken off. The title (`q`) isn't checked: it's a heading, not a fact.
- Both sides are reduced to lower-case words (punctuation, quotes and dashes ignored).
- "exact": the line's words appear in that order on the page. "close": rapidfuzz partial_ratio >= CLOSE (the best
  matching stretch of the page differs by a few characters: small wording differences). Otherwise the line is flagged,
  with the closest stretch of the page found and its score.
- A page that can't be fetched or has no text flags every line of its passages (reason "page not fetched").
- Passages without an outside page (team Q&As, the first-aid guides, the breed guides: they link to the app itself)
  aren't checked; they're counted in the summary.
"""
import hashlib
import json
import re
import subprocess
import sys
import time
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ai-server" / "results" / "a3"
CACHE = OUT / "cache"
SHEET = ROOT / "docs" / "a3" / "source-check-flagged.csv"
JUDGE_IN = OUT / "judge-input.jsonl"   # for the Colab teacher (a3_judge.ipynb)
# Pages the script couldn't fetch: the user opens them in a browser, selects all the article text and saves it as
# plain text (UTF-8) under this name in results/a3/manual/ (gitignored, like the cache). `check` then uses it.
MANUAL = OUT / "manual"
MANUAL_PAGES = {
    "https://bicol.doh.gov.ph/news-releases/doh-bicol-chd-urges-immediate-treatment-after-animal-bites-scratches-responsible-pet-ownership-key-to-rabies-prevention/": "doh-bicol-animal-bites.txt",
    "https://capcvet.org/guidelines/general-guidelines/": "capc-general-guidelines.txt",
    "https://catvets.com/resource/permethrin-poisoning-and-cats-endorsement/": "catvets-permethrin.txt",
    "https://newsinfo.inquirer.net/2044154/rabies-cases-in-ph-almost-doubled-between-2020-and-2024": "inquirer-rabies-cases.txt",
    "https://www.bai.gov.ph/cc/citizens%20charter%20(nvqsd": "bai-nvqsd-citizens-charter.txt",
}
# Credited links that are broken, and a working link to the same page, used only for checking: the passage keeps
# its credited link until the team changes it.
LINK_FIX = {
    # the credited link is cut off before ").pdf"; found 2026-11-29 (same 574,705-byte PDF on prodtest.bai.gov.ph)
    "https://www.bai.gov.ph/cc/citizens%20charter%20(nvqsd": "https://www.bai.gov.ph/cc/citizens%20charter%20(nvqsd).pdf",
}
# Risk order on the sheet: a wrong number or a wrong safety instruction can hurt a pet; the rest is checked after.
SAFETY = re.compile(r"\b(go (now|straight|right|to (a|your|the) (vet|clinic|nearest|animal))|vet now|clinic now|right away|"
                    r"immediately|straight away|promptly|as soon as possible|asap|go to (your|the|a|an)|take (him|her|them|your \w+) (in|to)|urgent|emergency|24-hour|life-threatening|"
                    r"call (your|a|the) vet|see (your|a) vet|ask your vet|(don'?t|do not|never|avoid) (give|use|put|make|let|feed|apply|wait|skip|rely)|"
                    r"never|poison\w*|toxic|dose\w*|dosage|mg|ml|milligram\w*|tablet\w*|per kg|kg)\b", re.I)


def risk_of(r):
    if r.get("reason", "").startswith("numbers"):
        return "1 number not on the page"
    if SAFETY.search(r["line"]):
        return "2 safety line"
    return "3 other"
CLOSE = 90          # character match (rapidfuzz partial_ratio) for "close"
WORDS = 0.75        # share of a line's key words found together on the page for "reworded"
WINDOW = 40         # "together": within this many page words (or 3 times the line's length)
MIN_KEYS = 3        # a line with fewer key words is "short" and not judged
FALSE_MATCH = 0.05  # meaning step: its cut-off lets through at most this share of lines compared with a page they don't credit
MODEL = "sentence-transformers/all-MiniLM-L6-v2"  # the app's search model; used from this computer's cache, offline
# A generic client name: no project or personal details go to outside sites.
# A site that refuses it is recorded as not fetched, not retried in disguise.
AGENTS = ["Mozilla/5.0 (compatible; source-check/1.0)"]


def library():
    out = subprocess.run(["node", str(ROOT / "scripts" / "library-dump.mjs")], capture_output=True, check=True, cwd=ROOT)
    return json.loads(out.stdout.decode("utf8"))


def outside(e):
    return (e.get("url") or "").startswith("http")


def key(url):
    return hashlib.sha1(url.encode("utf8")).hexdigest()[:16]


def fetch():
    import requests
    CACHE.mkdir(parents=True, exist_ok=True)
    log_path = OUT / "fetch.json"
    log = json.loads(log_path.read_text("utf8")) if log_path.exists() else {}
    urls = sorted({e["url"] for e in library() if outside(e)})
    last = {}
    for n, url in enumerate(urls, 1):
        if log.get(url, {}).get("ok"):
            continue
        host = urlparse(url).netloc
        wait = 1.5 - (time.time() - last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        rec = {"ok": False}
        for agent in AGENTS:
            try:
                r = requests.get(LINK_FIX.get(url, url), headers={"User-Agent": agent, "Accept-Language": "en"}, timeout=40)
                last[host] = time.time()
                rec = {"ok": r.status_code == 200 and len(r.content) > 0, "status": r.status_code, "final": r.url,
                       "type": r.headers.get("content-type", ""), "bytes": len(r.content),
                       **({"fetched_from": LINK_FIX[url]} if url in LINK_FIX else {})}
                if rec["ok"]:
                    (CACHE / key(url)).write_bytes(r.content)
                    break
            except Exception as ex:  # network errors are recorded, not fatal
                rec = {"ok": False, "error": f"{type(ex).__name__}: {ex}"[:200]}
        log[url] = rec
        print(f"[{n}/{len(urls)}] {rec.get('status', rec.get('error'))} {url}", flush=True)
        log_path.write_text(json.dumps(log, indent=1), "utf8")
    log_path.write_text(json.dumps(log, indent=1), "utf8")
    print(f"fetched {sum(1 for u in urls if log.get(u, {}).get('ok'))} of {len(urls)} pages")


def page_text(url, rec):
    raw = (CACHE / key(url)).read_bytes()
    if "pdf" in rec.get("type", "") or raw[:5] == b"%PDF-":
        from pypdf import PdfReader
        return "\n".join((p.extract_text() or "") for p in PdfReader(BytesIO(raw)).pages)
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(raw, "lxml")
    for t in soup(["script", "style", "noscript", "svg", "template"]):
        t.decompose()
    return soup.get_text("\n")


WORD = re.compile(r"[^\W_]+", re.UNICODE)


def words(text):
    """Lower-case words with their spans in the original text."""
    return [(m.group(0).lower(), m.start(), m.end()) for m in WORD.finditer(text)]


def lines_of(a):
    out = []
    for raw in (a or "").split("\n"):
        line = re.sub(r"^\s*(?:[-*•]|\d+[.)])\s+", "", raw).strip()
        if not line:
            continue
        for s in re.split(r"(?<=[.!?])\s+(?=[A-Z\"“(])", line):
            if WORD.search(s):
                out.append(s.strip())
    return out


STOP = set("""a an the and or but if so as at by for from in into of on onto to with without than then that this these those
it its is are was were be been being am do does did done have has had having can could will would should may might
must shall not no nor your you yours they them their there here he him his she her we our us i me my what which who
whom when where why how all any both each few more most other some such only own same too very just also about over under
again once up down out off s t don doesn isn aren won""".split())


def stem(w):
    w = w.lower()
    if len(w) > 4 and w.endswith("ies"):
        w = w[:-3] + "y"
    for suf in ("ing", "ed", "es", "ly", "s"):
        if len(w) > len(suf) + 2 and w.endswith(suf):
            w = w[: -len(suf)]
            break
    if len(w) > 3 and w.endswith("e"):
        w = w[:-1]
    return w


def key_words(toks):
    """(stem, token index) for the words that carry meaning: no small words; numbers kept."""
    return [(stem(w), i) for i, (w, _, _) in enumerate(toks) if w not in STOP and (len(w) > 2 or w.isdigit())]


def coverage(line_keys, page_keys, width):
    """Best share of the line's key words found within `width` page words of each other, and that stretch."""
    need = set(k for k, _ in line_keys)
    if not need:
        return 0.0, None
    hits = [(k, i) for k, i in page_keys if k in need]
    best, span, lo, count = 0, None, 0, {}
    for hi in range(len(hits)):
        count[hits[hi][0]] = count.get(hits[hi][0], 0) + 1
        while hits[hi][1] - hits[lo][1] > width:
            c = hits[lo][0]
            count[c] -= 1
            if not count[c]:
                del count[c]
            lo += 1
        if len(count) > best:
            best, span = len(count), (hits[lo][1], hits[hi][1])
    return best / len(need), span


def sentences(text):
    """The page's sentences (and pairs of neighbouring ones), for the meaning step."""
    parts = [re.sub(r"\s+", " ", x).strip() for x in re.split(r"(?<=[.!?:;])\s+|\n\s*\n|\n(?=\s*[-•*\d])", text)]
    parts = [x for x in parts if len(WORD.findall(x)) >= 3 and len(x) < 600]
    return parts + [a + " " + b for a, b in zip(parts, parts[1:])]


def meaning_step(rows, pages, lib):
    """Lines not found by words: compare their meaning with each sentence of the credited page (all-MiniLM-L6-v2,
    cosine). The cut-off is set from a control, not by eye: every such line is also compared with a page it doesn't
    credit (the next page in the list, a different site where possible), and the cut-off is the lowest score that
    lets through at most FALSE_MATCH of those. A line at or over it, with its numbers on the page, is "same_meaning"."""
    import os
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    import numpy as np
    from sentence_transformers import SentenceTransformer
    model = SentenceTransformer(MODEL)
    enc = lambda xs: model.encode(xs, batch_size=128, normalize_embeddings=True, show_progress_bar=False)
    todo = [r for r in rows if r["result"] == "flagged" and r.get("reason") != "page not fetched"]
    urls = sorted(u for u, p in pages.items() if p)
    sent = {u: sentences(pages[u]["text"]) for u in urls}
    vec = {u: enc(sent[u]) if sent[u] else None for u in urls}
    host = lambda u: urlparse(u).netloc
    other = {}
    for i, u in enumerate(urls):
        rest = urls[i + 1:] + urls[:i]
        other[u] = next((v for v in rest if host(v) != host(u)), rest[0])
    lv = enc([r["line"] for r in todo]) if todo else []
    best = lambda v, u: (float((vec[u] @ v).max()), int((vec[u] @ v).argmax())) if vec[u] is not None else (0.0, -1)
    control = []
    for r, v in zip(todo, lv):
        score, at = best(v, r["url"])
        r["meaning"] = round(score, 3)
        r["meaning_match"] = sent[r["url"]][at] if at >= 0 else ""
        if vec[r["url"]] is not None:
            order = (vec[r["url"]] @ v).argsort()[::-1][:3]
            r["context"] = [sent[r["url"]][int(j)] for j in order]
        control.append(best(v, other[r["url"]])[0])
    control.sort()
    cut = round(control[min(len(control) - 1, int(len(control) * (1 - FALSE_MATCH)))], 3) if control else 1.0
    for r in todo:
        if r["meaning"] >= cut and not r.get("reason", "").startswith("numbers"):
            r["result"] = "same_meaning"
            r["closest"] = r["meaning_match"]
            r.pop("reason", None)
        elif r["meaning"] >= cut or r.get("words_found", 0) < 0.5:
            r["closest"] = r["meaning_match"]  # the sentence closest in meaning
    return {"cut": cut, "control_lines": len(control), "lines_compared": len(todo),
            "control_median": round(control[len(control) // 2], 3) if control else None}


def check():
    from rapidfuzz import fuzz
    import bisect
    log = json.loads((OUT / "fetch.json").read_text("utf8"))
    lib = library()
    pages, manual_used = {}, []
    for url in {e["url"] for e in lib if outside(e)}:
        rec = log.get(url, {})
        manual = MANUAL / MANUAL_PAGES.get(url, "-")
        if manual.is_file():
            text = manual.read_text("utf8", errors="replace")
            manual_used.append(url)
        elif not rec.get("ok"):
            pages[url] = None
            continue
        else:
            text = page_text(url, rec)
        toks = words(text)
        if not toks:
            pages[url] = None
            continue
        starts, pos = [], 0
        for w, _, _ in toks:
            starts.append(pos)
            pos += len(w) + 1
        pages[url] = {"text": text, "toks": toks, "flat": " ".join(w for w, _, _ in toks), "starts": starts,
                      "keys": key_words(toks), "numbers": {w for w, _, _ in toks if w.isdigit()}}

    def snippet(page, a, b):
        return re.sub(r"\s+", " ", page["text"][page["toks"][a][1]:page["toks"][b][2]]).strip()

    rows, skipped = [], {}
    for e in lib:
        if not outside(e):
            k = e["kind"] + (": " + e["src"] if e["kind"] == "qa" else "")
            skipped[k] = skipped.get(k, 0) + 1
            continue
        page = pages[e["url"]]
        for i, line in enumerate(lines_of(e["a"]), 1):
            ltoks = words(line)
            norm = " ".join(w for w, _, _ in ltoks)
            row = {"id": e["id"], "kind": e["kind"], "line_no": i, "line": line, "src": e["src"], "url": e["url"],
                   "score": None, "words_found": None, "closest": ""}
            if page is None:
                row.update(result="flagged", reason="page not fetched")
                rows.append(row)
                continue
            if f" {norm} " in f" {page['flat']} ":
                row.update(result="exact", score=100, words_found=1.0)
                rows.append(row)
                continue
            al = fuzz.partial_ratio_alignment(norm, page["flat"])
            a_ = max(0, bisect.bisect_right(page["starts"], al.dest_start) - 1)
            b_ = max(a_, bisect.bisect_right(page["starts"], max(al.dest_start, al.dest_end - 1)) - 1)
            lkeys = key_words(ltoks)
            share, span = coverage(lkeys, page["keys"], max(WINDOW, 3 * len(ltoks)))
            missing_numbers = sorted({w for w, _, _ in ltoks if w.isdigit()} - page["numbers"])
            row.update(score=round(al.score, 1), words_found=round(share, 2))
            if al.score >= CLOSE:
                row.update(result="close", closest=snippet(page, a_, b_))
                rows.append(row)
                continue
            row["closest"] = snippet(page, *span) if span and share >= 0.5 else snippet(page, a_, b_)
            if len({k for k, _ in lkeys}) < MIN_KEYS:
                row.update(result="short")  # too few key words to judge either way
            elif share >= WORDS and not missing_numbers:
                row.update(result="reworded")
            else:
                row.update(result="flagged", reason=("numbers not on the page: " + ", ".join(missing_numbers)) if missing_numbers
                           else "not found on the page (by words or meaning)")
            rows.append(row)

    meaning_cut = meaning_step(rows, pages, lib)
    flagged = [r for r in rows if r["result"] == "flagged"]
    by_kind = {}
    for r in rows:
        k = by_kind.setdefault(r["kind"], {"lines": 0, "exact": 0, "close": 0, "reworded": 0, "same_meaning": 0, "short": 0, "flagged": 0})
        k["lines"] += 1
        k[r["result"]] += 1
    summary = {
        "passages_checked": len({r["id"] for r in rows}),
        "pages": len(pages), "pages_fetched": sum(1 for p in pages.values() if p),
        "pages_not_fetched": sorted(u for u, p in pages.items() if not p), "pages_saved_by_hand": sorted(manual_used),
        "lines": len(rows), "exact": sum(r["result"] == "exact" for r in rows),
        "close": sum(r["result"] == "close" for r in rows), "reworded": sum(r["result"] == "reworded" for r in rows),
        "same_meaning": sum(r["result"] == "same_meaning" for r in rows), "short_not_judged": sum(r["result"] == "short" for r in rows), "flagged": len(flagged),
        "flagged_distinct_lines": len({r["line"] for r in flagged}),
        "sheet_rows": len({(r["url"], r["line"]) for r in flagged}),
        "distinct_qa_texts_checked": len({e["a"] for e in lib if outside(e) and e["kind"] == "qa"}),
        "distinct_qa_texts_with_a_flag": len({next(e["a"] for e in lib if e["id"] == r["id"]) for r in flagged if r["kind"] == "qa"}),
        "flagged_not_fetched": sum(r.get("reason") == "page not fetched" for r in flagged),
        "passages_with_a_flag": len({r["id"] for r in flagged}),
        "by_kind": by_kind, "not_checked_no_outside_page": skipped,
        "meaning_cut": meaning_cut, "rules": {"close_from": CLOSE, "false_match": FALSE_MATCH, "model": MODEL, "reworded_from_key_words": WORDS, "window_words": WINDOW, "min_key_words": MIN_KEYS},
    }
    (OUT / "source-check.json").write_text(json.dumps({"made": time.strftime("%Y-%m-%d %H:%M"), "summary": summary,
                                                      "rows": rows}, indent=1, ensure_ascii=False), "utf8")
    import csv
    SHEET.parent.mkdir(parents=True, exist_ok=True)
    with SHEET.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["row", "risk", "passage_ids", "kind", "line_no", "line", "credited_source", "credited_page", "reason",
                    "key_words_found", "meaning_score", "closest_match_on_page", "review_decision", "checked_by", "review_note"])
        groups = {}
        for r in sorted(flagged, key=lambda r: (risk_of(r), r["url"], r["id"].split("-")[0], r["line_no"], r["id"])):
            groups.setdefault((r["url"], r["line"]), []).append(r)
        judge = []
        for n, same in enumerate(groups.values(), 1):
            r, row = same[0], f"s{n:03d}"
            ids = "; ".join(dict.fromkeys(x["id"] for x in same))
            w.writerow([row, risk_of(r), ids, r["kind"], r["line_no"], r["line"], r["src"], r["url"], r["reason"],
                        "" if r["words_found"] is None else f"{round(r['words_found'] * 100)}%", r.get("meaning", ""), r["closest"], "", "", ""])
            # The page text the teacher sees: the closest stretch found, and the 3 sentences closest in meaning.
            ctx = list(dict.fromkeys(x for x in [r["closest"], *r.get("context", [])] if x))
            if ctx:
                judge.append({"row": row, "risk": risk_of(r), "passage_ids": ids, "line": r["line"], "source": r["src"],
                              "page": r["url"], "page_text": ctx})
    with JUDGE_IN.open("w", encoding="utf8", newline="\n") as f:
        for j in judge:
            f.write(json.dumps(j, ensure_ascii=False) + "\n")
    summary["risk"] = {k: sum(1 for same in groups.values() if risk_of(same[0]) == k) for k in
                       ("1 number not on the page", "2 safety line", "3 other")}
    summary["judge_input_rows"] = len(judge)
    (OUT / "source-check.json").write_text(json.dumps({"made": time.strftime("%Y-%m-%d %H:%M"), "summary": summary,
                                                      "rows": rows}, indent=1, ensure_ascii=False), "utf8")
    print(json.dumps(summary, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    {"fetch": fetch, "check": check}[sys.argv[1] if len(sys.argv) > 1 else "check"]()
