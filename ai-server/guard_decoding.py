"""Keeps v6 from writing text the app's checks would block, while it writes (2026-11-28, v8 plan Decisions 23).

The live app checks v6's finished answer (src/lib/strictCheck.js): made-up words ("Goose:"), repeated lines, cut-off
answers are blocked and the owner gets the checked answer instead. This guard works one step earlier, in the
generation loop (onnx_chat.py stream(guard=...)). At each step the model's candidates are tried best first, and the
first one that passes is taken:
  - word-pieces: a token with letters or digits must be one found in the allowed text (the passages sent, the pet's
    details, the owner's messages) or in v6's fixed template phrases and words (src/lib/v6TemplateWords.json);
  - words: every word must be a word of that text or a template word (case aside), so allowed pieces can't be
    joined into a new word: a word is only continued while it is still the start of an allowed word, and only ended
    when it is a whole one;
  - numbers: the same for each run of digits, against the numbers of that text and the template ("24"): without
    this, the first run joined allowed digit pieces into "24-44 days", and the app's check blocked it for "44";
  - repeated lines: a line can't be written a second time;
  - no_repeat_ngram: the same run of NGRAM tokens can't appear twice in the answer (the passages themselves can be
    copied: the prompt isn't counted).
If none of the best TOP_K candidates passes, the answer stops there and `stopped` says why: the app then shows its
checked answer at once (api/ask.py sends BLOCKED) instead of waiting for a long answer it would reject.
The app's checks stay as a second safety net."""
import json
import os
import re

_HERE = os.path.dirname(os.path.abspath(__file__))
_TEMPLATE_FILE = next(p for p in (os.path.join(_HERE, "v6TemplateWords.json"), os.path.join(_HERE, "..", "src", "lib", "v6TemplateWords.json"))
                      if os.path.exists(p))
TEMPLATE = json.load(open(_TEMPLATE_FILE, encoding="utf-8"))
TOP_K = 64      # candidates tried per step, best first
NGRAM = 10      # no_repeat_ngram_size, on the answer's own tokens
WORD = re.compile(r"[^\W\d_]+")
NUMBER = re.compile(r"\d+")


def allowed_text(messages, system_prompt):
    """What v6 may draw on: its system message without the fixed instructions (= the pet's details and the passages,
    as prompting.build_messages and the app's chatMessages add them) and the owner's messages."""
    system = next((m["content"] for m in messages if m["role"] == "system"), "")
    if system.startswith(system_prompt):
        system = system[len(system_prompt):]
    return system + "\n" + "\n".join(m["content"] for m in messages if m["role"] == "user")


class Guard:
    def __init__(self, tok, text, stop_ids):
        self.tok, self.stop = tok, set(stop_ids)
        words = {w.lower() for w in WORD.findall(text)} | {w.lower() for p in TEMPLATE["phrases"] for w in WORD.findall(p)}
        words |= set(TEMPLATE["words"]) | set("abcdefghijklmnopqrstuvwxyz")
        self.words = words
        self.prefixes = {w[:i] for w in words for i in range(1, len(w) + 1)}
        # List numbers ("4. Call your vet") don't count, as in the app's number check (evidence.js numbersIn): with them,
        # v6 wrote "go in the next 24-4 days".
        listless = re.sub(r"(?m)^\s*\d+[.)]\s", "", text)
        numbers = set(NUMBER.findall(listless)) | {n for p in TEMPLATE["phrases"] for n in NUMBER.findall(p)}
        self.numbers, self.number_prefixes = numbers, {n[:i] for n in numbers for i in range(1, len(n) + 1)}
        ids =set(tok.encode(text, add_special_tokens=False).ids)
        for p in TEMPLATE["phrases"]:
            ids.update(tok.encode(p, add_special_tokens=False).ids)
        for w in words:
            for v in (w, " " + w, w.capitalize(), " " + w.capitalize()):
                ids.update(tok.encode(v, add_special_tokens=False).ids)
        self.ids = ids
        self.pieces = {}
        self.out, self.text, self.lines, self.stopped = [], "", set(), None

    def piece(self, i):
        if i not in self.pieces:
            self.pieces[i] = self.tok.decode([i])
        return self.pieces[i]

    def _partial(self, pattern):
        m = re.search(pattern + "$", self.text)
        return m.group(0).lower() if m else ""

    def ok(self, i):
        """Would this token keep the answer passable?"""
        word, num, line = self._partial(r"[^\W\d_]+"), self._partial(r"\d+"), self.text.rsplit("\n", 1)[-1]
        if i in self.stop:
            return (not word or word in self.words) and (not num or num in self.numbers) and not self._seen(line)
        p = self.piece(i)
        if any(c.isalnum() for c in p) and i not in self.ids:
            return False
        for c in p:
            if not c.isalpha():
                if word and word not in self.words:
                    return False
                word = ""
            if not c.isdigit():
                if num and num not in self.numbers:
                    return False
                num = ""
            if c.isalpha():
                word += c.lower()
            elif c.isdigit():
                num += c
            if c == "\n":
                if self._seen(line):
                    return False
                line = ""
            else:
                line += c
        if (word and word not in self.prefixes) or (num and num not in self.number_prefixes):
            return False
        if len(self.out) >= NGRAM - 1:
            gram = tuple(self.out[-(NGRAM - 1):]) + (i,)
            if any(tuple(self.out[k:k + NGRAM]) == gram for k in range(len(self.out) - NGRAM + 1)):
                return False
        return True

    def _seen(self, line):
        key = line.strip().lower()
        return bool(key) and key in self.lines

    def pick(self, logits):
        """The best candidate that passes, or None (then `stopped` says why)."""
        top = logits.argsort()[::-1][:TOP_K]
        for i in top:
            i = int(i)
            if self.ok(i):
                return i
        self.stopped = "no allowed continuation among the model's top candidates"
        return None

    def take(self, i):
        before = self.text
        self.out.append(i)
        if i not in self.stop:
            self.text += self.piece(i)
        for line in (before.rsplit("\n", 1)[-1] + self.text[len(before):]).split("\n")[:-1]:
            if line.strip():
                self.lines.add(line.strip().lower())
