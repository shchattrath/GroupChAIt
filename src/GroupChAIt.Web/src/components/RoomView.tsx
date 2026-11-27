import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { api } from "../api";
import type { AppState, MediaSearchItem, MediaSearchResult, RoomEvent, RoomUi } from "../types";
import { AttachmentList } from "./attachments/AttachmentList";
import { Avatar } from "./Avatars";
import { ConfirmButton, Crown, GitDrawer, StatusPill, errText, formatTime, leadFirst, shortPath } from "./common";
import { ArtifactChips, type WindowPayload } from "./windows/ArtifactWindow";
import { extractArtifacts } from "./windows/extractArtifacts";

interface Props {
  state: AppState;
  ui: RoomUi;
  onUi: (p: Partial<RoomUi>) => void;
  onOpenWindow: (payload: WindowPayload) => void;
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

export function RoomView({ state, ui, onUi, onOpenWindow, refresh, toast }: Props) {
  const { roster, events, notes, roomPaused, pausedProfileIds } = state;
  const { notesOpen, target, draft, noteKey, noteText } = ui;
  const setNotesOpen = (f: (v: boolean) => boolean) => onUi({ notesOpen: f(notesOpen) });
  const setTarget = (v: string) => onUi({ target: v });
  const setDraft = (v: string) => onUi({ draft: v });
  const setNoteKey = (v: string) => onUi({ noteKey: v });
  const setNoteText = (v: string) => onUi({ noteText: v });
  const [gitCwd, setGitCwd] = useState<string | null>(null);
  const [openPickerEventId, setOpenPickerEventId] = useState<string | null>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifQuery, setGifQuery] = useState("");
  const [gifLoading, setGifLoading] = useState(false);
  const [gifResult, setGifResult] = useState<MediaSearchResult | null>(null);
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const baseline = useRef<number | null>(null);

  useEffect(() => {
    if (!openPickerEventId) return;
    const onDown = (e: Event) => {
      if (!(e.target as Element | null)?.closest?.(".react-add")) setOpenPickerEventId(null);
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOpenPickerEventId(null);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openPickerEventId]);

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
  const editing = notes.find((n) => n.key === noteKey.trim());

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

  const searchGifs = async (e: FormEvent) => {
    e.preventDefault();
    const q = gifQuery.trim();
    if (!q || gifLoading) return;
    setGifLoading(true);
    try {
      setGifResult(await api.searchMedia("gif", q, 8));
    } catch (err) {
      toast(errText(err), true);
    } finally {
      setGifLoading(false);
    }
  };

  const sendGif = async (item: MediaSearchItem) => {
    if (sending) return;
    const ids = target === "everyone" ? roster.map((r) => r.profileId) : target === "room" ? [] : [target];
    setSending(true);
    try {
      await api.send(draft.trim(), ids, undefined, [
        {
          type: item.type,
          url: item.url,
          mimeType: item.mimeType,
          title: item.title,
          provider: item.provider,
          previewUrl: item.previewUrl,
          width: item.width,
          height: item.height,
        },
      ]);
      setDraft("");
      setGifOpen(false);
      stick.current = true;
      await refresh();
    } catch (err) {
      toast(errText(err), true);
    } finally {
      setSending(false);
    }
  };

  const respondingNames = roster.filter((r) => r.responding).map((r) => `@${r.name}`);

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
        {leadFirst(roster).map((r) => {
          const muted = paused.has(r.profileId);
          return (
            <div key={r.profileId} className="roster-item" style={{ "--accent": r.accent } as CSSProperties}>
              <Avatar seed={r.profileId} accent={r.accent} size={36} />
              <div className="roster-main">
                <div className="roster-name">
                  <b>@{r.name}</b>
                  {r.role === "lead" ? <Crown /> : null}
                  {r.hasTempPrompt ? <span className="temp-chip">Temp</span> : null}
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
                <button type="button" className="note-key" onClick={() => { setNoteKey(n.key); setNoteText(n.content); }} title="Edit">
                  {n.key}
                </button>
                <span className="note-text">{n.content}</span>
                <span className="muted small">{n.authorName}</span>
                <ConfirmButton className="icon-btn" label="✕" ariaLabel={`Delete note ${n.key}`} confirmLabel="Delete" onConfirm={() => void run(() => api.deleteNote(n.key))} />
              </div>
            ))}
            {editing ? (
              <div className="muted small">
                Updating existing note <code>{editing.key}</code>{" "}
                <button type="button" className="btn small" onClick={() => { setNoteKey(""); setNoteText(""); }}>
                  Clear
                </button>
              </div>
            ) : null}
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
            <Message key={ev.eventId} ev={ev} accents={accents} reply={ev.replyToEventId ? byEvent.get(ev.replyToEventId) : undefined} fresh={ev.cursor > (baseline.current ?? 0)} picking={openPickerEventId === ev.eventId} onPicking={(open) => setOpenPickerEventId(open ? ev.eventId : null)} onCwd={setGitCwd} onOpenWindow={onOpenWindow} onReact={(id, emoji) => void run(() => api.reactToEvent(id, emoji))} />
          ))}
        </div>

        {respondingNames.length > 0 ? (
          <div className="typing-bar muted small">
            {respondingNames.join(", ")} {respondingNames.length === 1 ? "is" : "are"} preparing a response…
          </div>
        ) : null}

        {gifOpen ? (
          <section className="gif-popover enter">
            <form className="gif-search-row" onSubmit={(e) => void searchGifs(e)}>
              <input
                className="input grow"
                placeholder="Search GIFs (e.g. ship it, mind blown)…"
                maxLength={120}
                value={gifQuery}
                onChange={(e) => setGifQuery(e.target.value)}
                autoFocus
              />
              <button className="btn primary" disabled={!gifQuery.trim() || gifLoading}>
                {gifLoading ? "Searching…" : "Search"}
              </button>
              <button type="button" className="icon-btn" aria-label="Close GIF search" onClick={() => setGifOpen(false)}>
                ✕
              </button>
            </form>
            {gifResult && !gifResult.configured ? (
              <p className="muted small">{gifResult.setupHint ?? "No GIF provider API key is configured."}</p>
            ) : null}
            {gifResult?.configured && gifResult.items.length === 0 ? (
              <p className="muted small">No GIFs found.</p>
            ) : null}
            {gifResult?.configured && gifResult.items.length > 0 ? (
              <div className="gif-grid">
                {gifResult.items.map((item, idx) => (
                  <button
                    key={`${item.url}-${idx}`}
                    type="button"
                    className="gif-tile"
                    title={item.title ?? "Send GIF"}
                    disabled={sending}
                    onClick={() => void sendGif(item)}
                  >
                    <img src={item.previewUrl ?? item.url} alt={item.title ?? "GIF"} loading="lazy" />
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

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
          <button
            type="button"
            className={"btn" + (gifOpen ? " primary" : "")}
            aria-expanded={gifOpen}
            title="Search and send a GIF"
            onClick={() => setGifOpen((v) => !v)}
          >
            GIF
          </button>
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

function Message({ ev, accents, reply, fresh, picking, onPicking, onCwd, onOpenWindow, onReact }: { ev: RoomEvent; accents: Map<string, string>; reply?: RoomEvent; fresh: boolean; picking: boolean; onPicking: (open: boolean) => void; onCwd: (cwd: string) => void; onOpenWindow: (payload: WindowPayload) => void; onReact: (eventId: string, emoji: string) => void }) {
  const accent = ev.authorAccent ?? "#6366F1";
  const human = ev.authorKind === "human";
  const artifacts = useMemo(() => extractArtifacts(ev.body, human ? ev.authorName : `@${ev.authorName}`), [ev.body, ev.authorName, human]);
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
                  <button key={e} className="react-opt" onClick={() => { onPicking(false); onReact(ev.eventId, e); }}>
                    {e}
                  </button>
                ))}
              </span>
            ) : null}
            <button className="icon-btn react-trigger" title="Add reaction" aria-label="Add reaction" aria-expanded={picking} onClick={() => onPicking(!picking)}>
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
        {ev.body ? (
          <div className="msg-body">
            <Body text={ev.body} accents={accents} />
          </div>
        ) : null}
        <ArtifactChips artifacts={artifacts} onOpenWindow={onOpenWindow} />
        <AttachmentList attachments={ev.attachments} />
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
