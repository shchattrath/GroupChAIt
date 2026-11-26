import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { api } from "../api";
import type { AppState, RoomEvent } from "../types";
import { Avatar } from "./Avatars";
import { GitDrawer, StatusPill, errText, formatTime, shortPath } from "./common";

interface Props {
  state: AppState;
  refresh: () => Promise<void>;
  toast: (text: string, error?: boolean) => void;
}

const MENTION = /(@[A-Za-z0-9_-]+)/g;

function Body({ text, accents }: { text: string; accents: Map<string, string> }) {
  const parts = text.split(MENTION);
  return (
    <>
      {parts.map((p, i) => {
        if (!p.startsWith("@")) return p;
        const key = p.slice(1).toLowerCase();
        const accent = accents.get(key) ?? (key === "everyone" ? "#6366F1" : undefined);
        return accent ? (
          <span key={i} className="mention" style={{ "--accent": accent } as CSSProperties}>
            {p}
          </span>
        ) : (
          p
        );
      })}
    </>
  );
}

export function RoomView({ state, refresh, toast }: Props) {
  const { roster, events, notes, roomPaused, pausedProfileIds } = state;
  const [gitCwd, setGitCwd] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [target, setTarget] = useState("everyone");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [noteKey, setNoteKey] = useState("");
  const [noteText, setNoteText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const baseline = useRef<number | null>(null);

  const shown = useMemo(() => events.slice(-200), [events]);
  const newest = shown.length ? (shown[shown.length - 1]?.cursor ?? 0) : 0;
  if (baseline.current === null) baseline.current = newest;

  const accents = useMemo(() => {
    const m = new Map<string, string>();
    state.profiles.forEach((p) => m.set(p.displayName.toLowerCase(), p.accent));
    roster.forEach((r) => m.set(r.name.toLowerCase(), r.accent));
    return m;
  }, [state.profiles, roster]);
  const byEvent = useMemo(() => new Map(shown.map((e) => [e.eventId, e])), [shown]);
  const paused = useMemo(() => new Set(pausedProfileIds), [pausedProfileIds]);

  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [newest]);

  useEffect(() => {
    if (target !== "everyone" && target !== "room" && !roster.some((r) => r.profileId === target)) setTarget("everyone");
  }, [roster, target]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await refresh();
    } catch (e) {
      toast(errText(e), true);
    }
  };

  const togglePause = () => run(() => api.pause(!roomPaused, pausedProfileIds));
  const toggleMute = (id: string) =>
    run(() => api.pause(roomPaused, paused.has(id) ? pausedProfileIds.filter((p) => p !== id) : [...pausedProfileIds, id]));

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    const ids = target === "everyone" ? roster.map((r) => r.profileId) : target === "room" ? [] : [target];
    setSending(true);
    try {
      await api.send(body, ids);
      setDraft("");
      stick.current = true;
      await refresh();
    } catch (e) {
      toast(errText(e), true);
    } finally {
      setSending(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const saveNote = (e: FormEvent) => {
    e.preventDefault();
    const key = noteKey.trim();
    const content = noteText.trim();
    if (!key || !content) return;
    void run(async () => {
      await api.setNote(key, content);
      setNoteKey("");
      setNoteText("");
    });
  };

  return (
    <div className="room">
      <aside className="roster">
        <div className="rail-title">Agents</div>
        {roster.length === 0 ? <p className="muted small pad">No agents connected yet. Launch Copilot CLI with a profile’s command from the Agents tab.</p> : null}
        {roster.map((r) => {
          const muted = paused.has(r.profileId);
          return (
            <div key={r.profileId} className="roster-item" style={{ "--accent": r.accent } as CSSProperties}>
              <Avatar seed={r.profileId} accent={r.accent} size={36} />
              <div className="roster-main">
                <div className="roster-name">
                  <b>@{r.name}</b>
                  <StatusPill status={r.status} />
                </div>
                <div className="mono small muted ellipsis" title={r.cwd ?? ""}>
                  {shortPath(r.cwd)}
                </div>
                <div className="roster-actions">
                  <button className="btn small" disabled={!r.cwd} onClick={() => r.cwd && setGitCwd(r.cwd)}>
                    Diff
                  </button>
                  <button
                    className={"icon-btn" + (muted ? " active" : "")}
                    title={muted ? `Unmute ${r.name}'s doorbell` : `Mute ${r.name}'s doorbell`}
                    aria-label={muted ? "Unmute doorbell" : "Mute doorbell"}
                    aria-pressed={muted}
                    onClick={() => toggleMute(r.profileId)}
                  >
                    {muted ? "🔕" : "🔔"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </aside>

      <section className="room-main">
        <header className="topbar">
          <div>
            <h1>Room</h1>
            <div className="muted small">
              {roster.length} connected
            </div>
          </div>
          <div className="row">
            <button className={"pill action" + (notesOpen ? " on" : "")} aria-expanded={notesOpen} onClick={() => setNotesOpen((v) => !v)}>
              📌 Shared Notes <span className="count">{notes.length}</span>
            </button>
            <button className={"pill action" + (roomPaused ? " warn" : "")} onClick={togglePause}>
              {roomPaused ? "▶ Resume Doorbell" : "⏸ Pause Doorbell"}
            </button>
          </div>
        </header>

        {notesOpen ? (
          <section className="notes enter">
            {notes.length === 0 ? <p className="muted small">No pinned notes yet.</p> : null}
            {notes.map((n) => (
              <div className="note" key={n.key}>
                <code className="note-key" onClick={() => { setNoteKey(n.key); setNoteText(n.content); }} title="Edit">
                  {n.key}
                </code>
                <span className="note-text">{n.content}</span>
                <span className="muted small">{n.authorName}</span>
                <button className="icon-btn" aria-label={`Delete note ${n.key}`} onClick={() => run(() => api.deleteNote(n.key))}>
                  ✕
                </button>
              </div>
            ))}
            <form className="note-form" onSubmit={saveNote}>
              <input className="input mono" placeholder="key" maxLength={64} pattern="[A-Za-z0-9_-]{1,64}" value={noteKey} onChange={(e) => setNoteKey(e.target.value)} />
              <input className="input grow" placeholder="Note for everyone in the room" maxLength={2048} value={noteText} onChange={(e) => setNoteText(e.target.value)} />
              <button className="btn primary" disabled={!noteKey.trim() || !noteText.trim()}>
                Save
              </button>
            </form>
          </section>
        ) : null}

        <div
          className="timeline"
          ref={listRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {shown.length === 0 ? <div className="empty">Quiet in here. Say hi to your agents below.</div> : null}
          {shown.map((ev) => (
            <Message key={ev.eventId} ev={ev} accents={accents} reply={ev.replyToEventId ? byEvent.get(ev.replyToEventId) : undefined} fresh={ev.cursor > (baseline.current ?? 0)} onCwd={setGitCwd} onReact={(id, emoji) => void run(() => api.reactToEvent(id, emoji))} />
          ))}
        </div>

        <footer className="composer">
          <select className="input target" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Send to">
            <option value="everyone">Everyone</option>
            <option value="room">Room (unaddressed)</option>
            {roster.map((r) => (
              <option key={r.profileId} value={r.profileId}>
                @{r.name}
              </option>
            ))}
          </select>
          <textarea
            className="input grow"
            rows={2}
            placeholder="Message the room…  Enter to send, Shift+Enter for a new line"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
          />
          <button className="btn primary" disabled={!draft.trim() || sending} onClick={() => void send()}>
            Send
          </button>
        </footer>
      </section>

      {gitCwd ? <GitDrawer cwd={gitCwd} onClose={() => setGitCwd(null)} onToast={toast} /> : null}
    </div>
  );
}

const QUICK_EMOJI = ["👍", "👀", "😂", "🔥", "🎉", "❤️"];

function Reactions({ ev, onReact }: { ev: RoomEvent; onReact: (eventId: string, emoji: string) => void }) {
  const groups = new Map<string, string[]>();
  const mine = new Set<string>();
  (ev.reactions ?? []).forEach((r) => {
    groups.set(r.emoji, [...(groups.get(r.emoji) ?? []), r.actorName]);
    if (r.actorId === "human") mine.add(r.emoji);
  });
  if (groups.size === 0) return null;
  return (
    <div className="reactions">
      {[...groups].map(([emoji, names]) => (
        <button key={emoji} className={"react-pill" + (mine.has(emoji) ? " mine" : "")} title={names.join(", ")} aria-pressed={mine.has(emoji)} onClick={() => onReact(ev.eventId, emoji)}>
          {emoji} {names.length}
        </button>
      ))}
    </div>
  );
}

function Message({ ev, accents, reply, fresh, onCwd, onReact }: { ev: RoomEvent; accents: Map<string, string>; reply?: RoomEvent; fresh: boolean; onCwd: (cwd: string) => void; onReact: (eventId: string, emoji: string) => void }) {
  const [picking, setPicking] = useState(false);
  const accent = ev.authorAccent ?? "#6366F1";
  const human = ev.authorKind === "human";
  return (
    <article className={"msg" + (fresh ? " enter" : "") + (ev.kind === "ping" ? " ping" : "")} style={{ "--accent": accent } as CSSProperties}>
      <Avatar seed={ev.authorProfileId ?? ev.authorName} accent={accent} size={34} />
      <div className="msg-main">
        <div className="msg-head">
          <b className="msg-name">{human ? ev.authorName : `@${ev.authorName}`}</b>
          <span className="muted small">{formatTime(ev.createdAt)}</span>
          {ev.kind === "ping" ? <span className="pill soft">ping</span> : null}
          {ev.authorCwd ? (
            <button className="cwd-badge mono" title={`${ev.authorCwd} — view git summary`} onClick={() => onCwd(ev.authorCwd as string)}>
              {shortPath(ev.authorCwd, 28)}
            </button>
          ) : null}
          <span className="react-add">
            {picking ? (
              <span className="react-picker" role="group" aria-label="Pick a reaction">
                {QUICK_EMOJI.map((e) => (
                  <button key={e} className="react-opt" onClick={() => { setPicking(false); onReact(ev.eventId, e); }}>
                    {e}
                  </button>
                ))}
              </span>
            ) : null}
            <button className="icon-btn react-trigger" title="Add reaction" aria-label="Add reaction" aria-expanded={picking} onClick={() => setPicking((v) => !v)}>
              {picking ? "✕" : "☺+"}
            </button>
          </span>
        </div>
        {ev.replyToEventId ? (
          <div className="reply muted small">
            ↩ replying to {reply ? <b>@{reply.authorName}</b> : "an earlier message"}
            {reply ? <span className="ellipsis"> — {reply.body.slice(0, 80)}</span> : null}
          </div>
        ) : null}
        <div className="msg-body">
          <Body text={ev.body} accents={accents} />
        </div>
        <Reactions ev={ev} onReact={onReact} />
        {ev.targets.length > 0 ? (
          <div className="targets">
            {ev.targets.map((t) => (
              <span key={t.profileId} className="chip" style={{ "--accent": t.accent } as CSSProperties}>
                <i className="dot" />@{t.name}
                {t.deliveredAt ? <span className="receipt" title={`Delivered ${formatTime(t.deliveredAt)}`}>👀 delivered</span> : null}
                {t.acknowledgedAt ? (
                  <span className="receipt ack" title={t.acknowledgmentNote ?? `Acknowledged ${formatTime(t.acknowledgedAt)}`}>
                    👍 acknowledged
                  </span>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}
