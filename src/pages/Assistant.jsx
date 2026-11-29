import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useStore } from "../store/StoreContext";
import { useUI } from "../components/UIContext";
import Icon from "../components/Icon";
import { PetContextChips } from "../components/Health";
import { ASSISTANT_URL, CHAT_MODEL, askAssistant, chatChoice, chatSupport, conversation, petContext, setChatChoice, urgentGuides, wakeServer } from "../lib/assistant";
import { newId } from "../lib/utils";

/* Chat with the FurFriends assistant: one conversation per pet, and one about pets in general, so a follow-up
   never mixes two pets ("what about him?" after a question about another pet). Picking a pet opens its chat.
   The chats are saved to the owner's account (assistant_messages, src/lib/chatHistory.js), so they're there on
   any device; without that table, and on the shared demo and sample accounts, they stay in this tab
   (sessionStorage). Ratings go to the assistant_feedback table, so the team can measure accuracy and retrain. */
const chatKey = (user, room) => `ff-ai-chat:${user.id}:${room || "general"}`;
const tabChat = (user, room) => { try { return JSON.parse(sessionStorage.getItem(chatKey(user, room))) || []; } catch { return []; } };
const saveTabChat = (user, room, chat) => {
  try { chat.length ? sessionStorage.setItem(chatKey(user, room), JSON.stringify(chat)) : sessionStorage.removeItem(chatKey(user, room)); } catch { /* ignore */ }
};

const REASONS = ["Wrong or inaccurate", "Not about my pet", "Unsafe advice", "Didn't answer my question", "Hard to understand", "Other"];

function suggestions(pet) {
  if (!pet) return ["What vaccines does a puppy need?", "How do I keep my cat cool in hot weather?", "How often should I deworm my dog?", "Ayaw kumain ng aso ko, ano ang gagawin?"];
  const kind = pet.species === "Cat" ? "cat" : "dog";
  return [
    pet.weight ? `Is ${pet.weight} kg a healthy weight for ${pet.name}?` : `What's a healthy weight for ${pet.name}?`,
    `What health problems should I watch for${pet.breed ? ` in a ${pet.breed}` : ""}?`,
    `How do I keep ${pet.name} cool on hot days?`,
    `Ayaw kumain ng ${kind === "cat" ? "pusa" : "aso"} ko, ano ang gagawin?`,
  ];
}

export default function Assistant() {
  const { user, pets, rateAnswer, clearRating, chatSaved, loadChat, chatRooms, saveChatMessage, updateChatMessage, clearChat } = useStore();
  const { toast } = useUI();
  const [params, setParams] = useSearchParams();
  const petId = params.get("pet") || "";
  const pet = pets.find((p) => p.id === petId) || null;
  const room = pet?.id || "";                          // whose chat is open: a pet's id, or "" for pets in general
  const [chats, setChats] = useState({});             // the conversations opened so far, by room
  const [loaded, setLoaded] = useState({});           // rooms whose saved chat has been read from the account
  const [rooms, setRooms] = useState(() => new Set()); // rooms with a saved chat, for the dots on the pet buttons
  const start = (r) => (chatSaved ? [] : tabChat(user, r));
  const chat = chats[room] ?? start(room);
  const setChatIn = (r, update) => setChats((all) => ({ ...all, [r]: update(all[r] ?? start(r)) }));
  const hasChat = (r) => (chats[r] ? chats[r].length > 0 : chatSaved ? rooms.has(r) : tabChat(user, r).length > 0);
  const loading = chatSaved && !loaded[room];
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(null);         // the room waiting for an answer, or null
  const busy = asking !== null;
  const [preparing, setPreparing] = useState(null);   // % of the search model downloaded (first time only), or "waking"
  const [draft, setDraft] = useState("");              // the trained model's answer as it's being written
  const [aiChoice, setAiChoice] = useState(chatChoice);
  const [aiSupported, setAiSupported] = useState(false);
  useEffect(() => { chatSupport().then((s) => setAiSupported(!!s)); wakeServer(); }, []);
  const chooseAi = (v) => { setChatChoice(v); setAiChoice(v); };
  const abort = useRef(null);
  const saving = useRef(Promise.resolve());
  const end = useRef(null);
  const input = useRef(null);

  useEffect(() => { if (!chatSaved) for (const [r, c] of Object.entries(chats)) saveTabChat(user, r, c); }, [chats, user, chatSaved]);
  useEffect(() => { if (chatSaved) chatRooms().then(setRooms); }, [chatSaved]);   // eslint-disable-line react-hooks/exhaustive-deps
  // A pet's saved chat is read from the account the first time it's opened.
  useEffect(() => {
    if (!chatSaved || loaded[room]) return;
    let alive = true;
    loadChat(room).then((saved) => {
      if (!alive) return;
      if (saved) setChats((all) => ({ ...all, [room]: all[room]?.length ? all[room] : saved }));
      setLoaded((l) => ({ ...l, [room]: true }));
    });
    return () => { alive = false; };
  }, [chatSaved, room]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Before 2026-11-20 every pet shared one chat; it can't be split, so it's dropped.
  useEffect(() => { try { sessionStorage.removeItem(`ff-ai-chat:${user.id}`); } catch { /* ignore */ } }, [user]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [chat, busy, room]);
  useEffect(() => () => abort.current?.abort(), []);

  const pickPet = (id) => setParams(id ? { pet: id } : {}, { replace: true });

  const send = async (q = text) => {
    q = q.trim();
    if (!q || busy || loading) return;
    // The answer goes to the chat it was asked in, even if the owner opens another pet's chat meanwhile.
    const r = room, about = pet;
    const mine = { id: newId(), role: "user", content: q, urgent: urgentGuides(q).map((g) => g.slug) };
    const next = [...chat, mine];
    setChatIn(r, () => next); setText(""); setAsking(r);
    saveChatMessage(r, mine);
    setRooms((s) => new Set(s).add(r));
    abort.current = new AbortController();
    try {
      const { reply, model, match, related, generated, picked, sources, uncertain, ms } = await askAssistant({
        user, messages: next.filter((m) => !m.error), pet: about, signal: abort.current.signal, onStatus: setPreparing, onText: setDraft,
      });
      // Keep what the assistant saw alongside the answer, in case it's rated later.
      const answer = {
        id: newId(), fid: newId(), role: "assistant", content: reply, model, match, related, generated, picked, sources, uncertain, ms,
        q, petId: about?.id || null, ctx: petContext(about), convo: conversation(chat), rating: 0,
      };
      setChatIn(r, (c) => [...c, answer]);
      saveChatMessage(r, answer);
    } catch (e) {
      if (e.message === "Cancelled") return;
      setChatIn(r, (c) => [...c, { id: newId(), role: "assistant", error: true, content: e.message }]);
    } finally {
      setAsking(null); setPreparing(null); setDraft("");
      input.current?.focus();
    }
  };

  // Ratings save in order, so a quick change of mind can't be overwritten by an older request.
  const patch = (id, fields) => setChatIn(room, (c) => c.map((m) => (m.id === id ? { ...m, ...fields } : m)));
  const saveRating = (m) => {
    saving.current = saving.current.then(async () => {
      const err = m.rating
        ? await rateAnswer({ id: m.fid, petId: m.petId, question: m.q, answer: m.content, conversation: m.convo,
            petContext: m.ctx, model: m.model, rating: m.rating, reason: m.reason, comment: m.comment })
        : await clearRating(m.fid);
      if (err) toast(`Couldn't save your rating: ${err}`, "error");
    });
  };
  const rate = (m, rating) => {
    const next = { ...m, rating: m.rating === rating ? 0 : rating, reason: null, comment: "", reasonDone: false };
    patch(m.id, next);
    updateChatMessage(next);
    saveRating(next);
  };
  const explain = (m, reason, comment) => {
    const next = { ...m, reason, comment, reasonDone: true };
    patch(m.id, next);
    updateChatMessage(next);
    if (reason || comment) { saveRating(next); toast("Thanks, that helps the team improve the assistant."); }
  };

  // "New chat" starts this pet's conversation over (and deletes the saved one); the other pets' chats stay.
  const clear = () => {
    if (asking === room) { abort.current?.abort(); setAsking(null); }
    setChatIn(room, () => []);
    clearChat(room);
    setRooms((s) => { const n = new Set(s); n.delete(room); return n; });
  };
  const onKey = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } };

  return (
    <>
      <div className="topbar">
        <div><h1>Ask FurFriends</h1><p>Ask in English, Tagalog or Taglish about food, care, behavior or symptoms. Answers come from checked pet-care sources.</p></div>
        {chat.length > 0 && <div className="actions"><button className="btn btn-ghost" onClick={clear}><Icon name="plus" /> New chat{pet ? ` about ${pet.name}` : ""}</button></div>}
      </div>

      {pets.length > 0 && (
        <div className="ai-about">
          <span>Chat about</span>
          <div className="chips">
            <button className={`chip ${!pet ? "on" : ""}`} onClick={() => pickPet("")} aria-pressed={!pet}>
              Pets in general{hasChat("") && <span className="chip-dot" aria-label=", has a conversation" />}
            </button>
            {pets.map((p) => (
              <button key={p.id} className={`chip ${pet?.id === p.id ? "on" : ""}`} onClick={() => pickPet(p.id)} aria-pressed={pet?.id === p.id}>
                {p.photo && <img src={p.photo} alt="" />}{p.name}{hasChat(p.id) && <span className="chip-dot" aria-label=", has a conversation" />}
              </button>
            ))}
          </div>
          {pet && <PetContextChips pet={pet} />}
        </div>
      )}

      <section className="card ai-card">
        <div className="ai-log" aria-live="polite">
          {loading && !chat.length ? (
            <div className="ai-start"><p>Opening your chat{pet ? ` about ${pet.name}` : ""}…</p></div>
          ) : !chat.length ? (
            <div className="ai-start">
              <div className="ai-start-ic"><Icon name="sparkle" size={28} /></div>
              <h3>{pet ? `What would you like to know about ${pet.name}?` : "What would you like to know?"}</h3>
              <p className="ai-lang"><Icon name="check" size={14} /> Understands Tagalog too, like "nagsusuka ang pusa ko".</p>
              {pet && <p>Answers are picked for {pet.species === "Cat" ? "cats" : "dogs"}, and weight and breed questions use {pet.name}'s breed guide.</p>}
              <div className="ai-suggest">
                {suggestions(pet).map((s) => <button key={s} className="ai-suggestion" onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          ) : (
            chat.map((m) => <Message key={m.id} m={m} onRate={rate} onExplain={explain} onAsk={send} />)
          )}
          {asking === room && (
            <div className="ai-msg bot">
              {draft
                ? <><span className="ai-avatar" aria-hidden="true"><Icon name="sparkle" size={17} /></span><div className="ai-turn"><div className="ai-bubble"><Reply text={draft} /></div></div></>
                : <div className="ai-bubble ai-typing" aria-label="The assistant is looking for an answer"><span /><span /><span /></div>}
              {preparing === "waking"
                ? <small className="ai-preparing">Waking up the FurFriends AI. After a quiet day this takes a minute or two.</small>
                : preparing !== null && <small className="ai-preparing">Getting the assistant ready on your device ({preparing}%). This only happens the first time.</small>}
            </div>
          )}
          {CHAT_MODEL && aiSupported && !aiChoice && (
            <div className="ai-optin">
              <b>Turn on the FurFriends AI?</b>
              <p>It writes answers from FurFriends' checked sources, and runs on this device. It downloads once (about 430 MB), so use Wi-Fi. Without it, you get the closest checked answer.</p>
              <div className="ai-why-acts">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => chooseAi("no")}>Not now</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => chooseAi("yes")}><Icon name="download" size={15} /> Download the AI</button>
              </div>
            </div>
          )}
          <div ref={end} className="ai-end" />
        </div>

        <form className="ai-compose" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="ai-row">
            <textarea ref={input} className="textarea ai-input" rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
              placeholder={busy && asking !== room ? `Waiting for the answer in ${pets.find((p) => p.id === asking)?.name || "the general"} chat…` : pet ? `Ask about ${pet.name}…` : "Ask a question…"}
              aria-label="Your question" disabled={busy || loading} />
            <button className="btn btn-primary ai-send" type="submit" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" size={18} /></button>
          </div>
          <div className="ai-foot">Pilot: it can pick the wrong answer, and it isn't a vet. In an emergency, go to a vet now.
            <details className="ai-foot-more">
              <summary>How it works</summary>
              {ASSISTANT_URL
                ? "FurFriends' own AI model, trained by the team, finds the best-matching checked sources (FurFriends' guides, CDC and FDA pages, open pet-care Q&As) and writes the answer from them. It runs on FurFriends' own server, so there's nothing to download. It can still get things wrong, so check the source. "
                : aiChoice === "yes"
                ? "FurFriends' own AI model, trained by the team, runs on your device. It finds the best-matching checked sources (FurFriends' guides, CDC and FDA pages, open pet-care Q&As) and writes the answer from them. It can still get things wrong, so check the source. "
                : "An open-source AI on your device picks the closest answer from FurFriends' guides and open pet-care Q&As. Check the question it matched. "}
              Rating an answer shares it with the FurFriends team to improve the assistant.{" "}
              {chatSaved ? "Your chats are saved to your account, one for each pet; \"New chat\" deletes that chat." : "Chats stay in this browser tab."}
              {CHAT_MODEL && aiSupported && aiChoice && (
                <> <button type="button" className="linkish" onClick={() => chooseAi(aiChoice === "yes" ? "no" : "yes")}>{aiChoice === "yes" ? "Use checked answers only" : "Turn on the FurFriends AI"}</button></>
              )}
            </details>
          </div>
        </form>
      </section>
    </>
  );
}

export function Message({ m, onRate, onExplain, onAsk }) {
  if (m.role === "user") {
    const guides = urgentGuides(m.content);
    return (
      <>
        <div className="ai-msg me"><div className="ai-bubble">{m.content}</div></div>
        {guides.length > 0 && (
          <div className="ai-urgent" role="alert">
            <Icon name="alert" size={18} />
            <div>
              <b>This could be an emergency.</b> Don't wait for an answer if your pet is struggling. Follow the guide and go to a vet.
              <div className="ai-urgent-links">
                {guides.map((g) => <Link key={g.slug} className="btn btn-sm em-card-btn" to={`/app/emergency/${g.slug}`}><Icon name={g.icon} size={14} /> {g.title}</Link>)}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }
  return (
    <div className="ai-msg bot">
      <span className="ai-avatar" aria-hidden="true"><Icon name="sparkle" size={17} /></span>
      <div className="ai-turn">
        <div className={`ai-bubble ${m.error ? "is-error" : ""}`}><Reply text={m.content} /></div>
        {m.generated && m.sources?.length
          ? <small className="ai-source">Written by the FurFriends AI from: {m.sources.map((s, i) => <span key={i}>{i > 0 && " · "}<SourceLink match={s} /></span>)}</small>
          : m.picked && m.sources?.length
            // The baseline (companion/baseline.js): whole sentences picked from these passages, nothing written.
            ? <small className="ai-source">Sentences picked by FurFriends from: {m.sources.map((s, i) => <span key={i}>{i > 0 && " · "}<SourceLink match={s} /></span>)}</small>
            : m.match && <Source match={m.match} />}
        {(m.generated || m.picked || m.match) && !m.error && (
          // Answers come from general pet-care sources: they can't take this pet's exam, history or tests into account.
          <small className="ai-note">
            {m.uncertain && "This is the closest checked information FurFriends has, and it may not fit your pet exactly. "}
            General pet-care information, not veterinary advice.
          </small>
        )}
        {m.related?.length > 0 && (
          <div className="ai-related">
            <span>Similar questions:</span>
            {m.related.map((r) => <button key={r.q} type="button" className="chip sm" onClick={() => onAsk(r.q)}>{r.q}</button>)}
          </div>
        )}
        {m.fid && <Rating m={m} onRate={onRate} onExplain={onExplain} />}
      </div>
    </div>
  );
}

/* Where the answer came from: owners can check it, and Stack Exchange's license requires the credit. */
function Source({ match }) {
  return (
    <small className="ai-source">
      {match.kind === "qa" && <>Matched: “{match.q}” · </>}
      <SourceLink match={match} />
    </small>
  );
}

function SourceLink({ match }) {
  const label = match.source || "FurFriends";
  if (match.url?.startsWith("#/")) return <Link to={match.url.slice(1)}>{label}</Link>;
  return match.url ? <a href={match.url} target="_blank" rel="noopener noreferrer">{label}</a> : label;
}

function Rating({ m, onRate, onExplain }) {
  const [reason, setReason] = useState(null);
  const [comment, setComment] = useState("");
  const label = m.rating === 1 ? "Thanks! Glad it helped." : m.rating === -1 ? "Thanks for telling us." : "Was this helpful?";
  return (
    <>
      <div className="ai-rate">
        <span>{label}</span>
        <button type="button" className={`ai-rate-btn ${m.rating === 1 ? "on" : ""}`} onClick={() => onRate(m, 1)} aria-pressed={m.rating === 1} aria-label="Helpful"><Icon name="thumbUp" size={15} /></button>
        <button type="button" className={`ai-rate-btn down ${m.rating === -1 ? "on" : ""}`} onClick={() => onRate(m, -1)} aria-pressed={m.rating === -1} aria-label="Not helpful"><Icon name="thumbDown" size={15} /></button>
      </div>
      {m.rating === -1 && !m.reasonDone && (
        <form className="ai-why" onSubmit={(e) => { e.preventDefault(); onExplain(m, reason, comment.trim()); }}>
          <b>What was wrong?</b>
          <div className="chips">
            {REASONS.map((r) => <button key={r} type="button" className={`chip sm ${reason === r ? "on" : ""}`} onClick={() => setReason(reason === r ? null : r)}>{r}</button>)}
          </div>
          <textarea className="textarea" rows={2} value={comment} onChange={(e) => setComment(e.target.value)}
            placeholder="What should the answer have said? (optional)" aria-label="What should the answer have said?" />
          <div className="ai-why-acts">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onExplain(m, null, "")}>Skip</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={!reason && !comment.trim()}>Send</button>
          </div>
        </form>
      )}
      {m.rating === -1 && m.reasonDone && m.reason && <small className="ai-why-done">{m.reason}{m.comment && ` · “${m.comment}”`}</small>}
    </>
  );
}

/* Plain-text replies with paragraphs and "- " / "1. " lists. No HTML from the model is rendered. */
function Reply({ text }) {
  return text.split(/\n{2,}/).map((block, i) => {
    const lines = block.split("\n");
    const bullets = lines.filter((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
    if (bullets.length && bullets.length >= lines.length - 1) {
      const head = bullets.length < lines.length ? lines[0] : null;
      const Tag = /^\s*\d/.test(bullets[0]) ? "ol" : "ul";
      return (
        <div key={i}>
          {head && <p>{head}</p>}
          <Tag>{bullets.map((l, j) => <li key={j}>{l.replace(/^\s*([-*•]|\d+[.)])\s+/, "")}</li>)}</Tag>
        </div>
      );
    }
    return <p key={i}>{lines.map((l, j) => <span key={j}>{j > 0 && <br />}{l}</span>)}</p>;
  });
}
