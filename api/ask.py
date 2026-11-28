"""The FurFriends AI on Vercel: POST /api/ask writes the answer from the app's checked passages with the team's
own model (DevShin00/furfriends-rag-v6) and streams it back, so owners download nothing.

The model is FURFRIENDS_AI_MODEL if that is set in Vercel (Project → Settings → Environment Variables, Production),
otherwise the default below. It is read when an instance starts, so a change needs a redeploy; it must be a PUBLIC
Hugging Face repo with config.json, tokenizer.json and onnx/model_q4.onnx (the function downloads without a token).
v6 (trained with pet profiles) is the default on branch ai-evidence-check since 2026-11-19, to try it on the preview.
In the offline test it declined more answerable questions than v2 (the app then shows the checked answer), see
ai-server/README.md. To go back to v2: set FURFRIENDS_AI_MODEL=DevShin00/furfriends-rag-v2 and redeploy.
(On 2026-10-30 furfriends-rag-v4 was not public, Hugging Face answered 401, and every answer failed: check the repo
is public before deploying a new default.)

  POST /api/ask
  Authorization: Bearer <Supabase access token>   (only logged-in FurFriends users get answers)
  body  { messages: [{ role, content }], pet: {...} | null, sources: [{ label, text }], no_decline?: true }
  200 → the answer as plain text, streamed as it's written; header X-Model: the model version
  429 → the monthly AI allowance is used up; 401 → not logged in; 400 → no sources (the model never answers
  without checked passages). The app then shows the closest checked answer.
  GET /api/ask → { ok, model, loaded }

Vercel's free plan includes 4 CPU-hours per 30 days and pauses the whole account (the app too) past that.
So every answer's CPU time goes into Supabase (public.ai_usage, supabase/migrations/20261028000000_ai_usage.sql),
and the function stops answering above AI_CPU_SECONDS_30D (3 hours). If it can't read that total, it doesn't
answer at all. The model (~430 MB) downloads from Hugging Face into memory when an instance starts.
"""
import os
import sys
import threading
import time

import httpx
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "ai-server"))
from onnx_chat import OnnxChat  # noqa: E402
from prompting import SYSTEM_PROMPT, build_messages, knows_profiles  # noqa: E402
from guard_decoding import Guard, allowed_text  # noqa: E402
from onnx_chat import STOP  # noqa: E402

MODEL = os.getenv("FURFRIENDS_AI_MODEL") or "DevShin00/furfriends-rag-v6"   # empty counts as unset
VERSION = MODEL.split("/")[-1].removeprefix("furfriends-")          # saved with ratings, e.g. "rag-v2"
# The pet's whole profile (life stage, diet, last checkup, health concerns) only for a model trained with it (v6 on);
# earlier models get the pet details they were trained with. FURFRIENDS_PET_CONTEXT=full|basic overrides it.
PET_FULL = (os.getenv("FURFRIENDS_PET_CONTEXT") or ("full" if knows_profiles(VERSION) else "basic")) == "full"
LIMIT = float(os.getenv("AI_CPU_SECONDS_30D", str(3 * 3600)))      # 75% of the Hobby plan's 4 CPU-hours
CHECK_USAGE = os.getenv("AI_USAGE_CHECK", "on") != "off"             # "off" only for testing on a laptop
MAX_NEW_TOKENS = 260
# The decoding guard (ai-server/guard_decoding.py): v6 may only write words of the passages, the pet's details, the
# owner's messages and its template, no line twice; "off" turns it off without a redeploy of the code.
GUARD = os.getenv("FURFRIENDS_GUARD", "on") != "off"
BLOCKED = "\u0004"   # sent after the answer when the guard stopped it; the app shows its checked answer instead
CAPPED = "\u0003"   # sent after the answer when it stopped at MAX_NEW_TOKENS; the app then blocks it (src/lib/strictCheck.js)
SUPABASE_URL = (os.getenv("SUPABASE_URL") or os.getenv("VITE_SUPABASE_URL") or "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("VITE_SUPABASE_PUBLISHABLE_KEY") or ""

app = FastAPI(title="FurFriends AI")
_chat = None
_load_lock = threading.Lock()
_run_lock = threading.Lock()    # one answer at a time per instance: it has one CPU


def chat():
    global _chat
    with _load_lock:
        if _chat is None:
            threads = len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else 0
            _chat = OnnxChat.from_hub(MODEL, threads=threads)
    return _chat


def supabase(method, path, token, **kw):
    headers = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    return httpx.request(method, f"{SUPABASE_URL}{path}", headers=headers, timeout=10, **kw)


def check(token):
    """Logged in, and the AI's CPU time over the last 30 days is under the limit."""
    if not token:
        raise HTTPException(401, "Please log in to use the assistant.")
    if not (SUPABASE_URL and SUPABASE_KEY):
        raise HTTPException(500, "The AI is missing its Supabase settings.")
    if supabase("GET", "/auth/v1/user", token).status_code != 200:
        raise HTTPException(401, "Your session has expired. Log in again to use the assistant.")
    if not CHECK_USAGE:
        return
    r = supabase("POST", "/rest/v1/rpc/ai_cpu_seconds_30d", token, json={})
    if r.status_code != 200:
        raise HTTPException(429, "The AI's usage counter isn't set up, so it isn't answering.")
    if float(r.json() or 0) >= LIMIT:
        raise HTTPException(429, "The FurFriends AI has used this month's free allowance.")


class Message(BaseModel):
    role: str
    content: str


class Source(BaseModel):
    label: str
    text: str


class AskBody(BaseModel):
    messages: list[Message]
    pet: dict | None = None
    sources: list[Source] | None = None
    # The app asks again with this when the model said "couldn't find" although its passages are strong (a
    # first-aid guide, or a close match): the answer may then not start with "I", "Yes" or "No" (no_decline_tokens),
    # and the app keeps it only if it passes its checks (assistant.js). rag-v6 declined such questions too often.
    no_decline: bool = False


@app.post("/api/ask")
def ask(body: AskBody, authorization: str | None = Header(default=None)):
    token = (authorization or "").removeprefix("Bearer ").strip()
    check(token)
    if not body.messages or body.messages[-1].role != "user":
        raise HTTPException(400, "The last message must be the user's question.")
    # The model only writes answers from checked passages. Without any, it would answer from memory, so it
    # doesn't answer at all (the app then shows its own "no checked answer" reply).
    if not body.sources:
        raise HTTPException(400, "No checked sources were sent with the question.")
    msgs = build_messages([m.model_dump() for m in body.messages], body.pet,
                          [s.model_dump() for s in body.sources[:3]] if body.sources else None, full_pet=PET_FULL)

    def answer():
        with _run_lock:
            start = time.process_time()   # this process's CPU time, the same thing Vercel counts
            try:
                last, steps = "", 0
                model = chat()
                ban = model.no_decline_tokens() if body.no_decline else ()
                guard = Guard(model.tok, allowed_text(msgs, SYSTEM_PROMPT), STOP) if GUARD else None
                for text in model.stream(msgs, max_new_tokens=MAX_NEW_TOKENS, ban_first=ban, guard=guard):
                    yield text[len(last):]
                    last, steps = text, steps + 1
                # stream() yields once per new token and stops early only at an end token, or when the guard stops it.
                if guard is not None and guard.stopped:
                    yield BLOCKED
                elif steps >= MAX_NEW_TOKENS:
                    yield CAPPED
            finally:
                used = time.process_time() - start
                if CHECK_USAGE:
                    try:
                        supabase("POST", "/rest/v1/ai_usage", token, json={"cpu_seconds": round(used, 1), "model": VERSION})
                    except httpx.HTTPError:
                        pass

    return StreamingResponse(answer(), media_type="text/plain; charset=utf-8", headers={"X-Model": VERSION})


@app.get("/api/ask")
def health():
    return {"ok": True, "model": VERSION, "loaded": _chat is not None, "petContext": "full" if PET_FULL else "basic"}
