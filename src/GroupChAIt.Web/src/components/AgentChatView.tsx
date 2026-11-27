import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { api } from "../api";
import type { AcpSessionSnapshot, AgentDraft, AppState, Profile } from "../types";
import { Avatar } from "./Avatars";
import { GitDrawer, errText, formatTime, shortPath } from "./common";
import { ArtifactChips, type WindowPayload } from "./windows/ArtifactWindow";
import { extractArtifacts } from "./windows/extractArtifacts";

interface Props {
  profile: Profile;
  state: AppState;
  version: number;
  acpVersion: number;
  saved: AgentDraft;
  onSave: (p: Partial<AgentDraft>) => void;
  onSnapshotUpdated: (s: AcpSessionSnapshot) => void;
  onOpenWindow: (payload: WindowPayload) => void;
  refresh: () => Promise<void>;
  toast: (text: string, error?: boolean) => void;
}

const DEFAULT_CWD = "C:\\Source\\GroupChAIt";

export type AgentUiState = "stopped" | "starting" | "idle" | "working";

export function uiState(status: string | undefined, isWorking: boolean | undefined): AgentUiState {
  if (status === "starting") return "starting";
  if (status === "ready" || status === "running") return isWorking ? "working" : "idle";
  return "stopped";
}

const STATE_LABEL: Record<AgentUiState, string> = { stopped: "Stopped", starting: "Starting…", idle: "Idle", working: "Working…" };

export function AgentChatView({ profile, state, version, acpVersion, saved, onSave, onSnapshotUpdated, onOpenWindow, refresh, toast }: Props) {
  const [snap, setSnap] = useState<AcpSessionSnapshot | null>(null);
  const { cwd: cwdInput, allowTool, allowAll, draft } = saved;
  const effectiveAllowAll = allowAll ?? profile.allowAllActions ?? false;
  const setCwdInput = (v: string) => onSave({ cwd: v });
  const setAllowTool = (v: boolean) => onSave({ allowTool: v });
  const setAllowAll = (v: boolean) => onSave({ allowAll: v });
  const setDraft = (v: string) => onSave({ draft: v });
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [gitCwd, setGitCwd] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const seq = useRef(0);
  const id = profile.id;

  // Ignore out-of-order GET responses so a slow fetch can't overwrite a newer snapshot.
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const s = await api.getAcpSession(id);
      if (n === seq.current) {
        setSnap(s);
        onSnapshotUpdated(s);
      }
    } catch {
      /* the next SSE refresh retries */
    }
  }, [id, onSnapshotUpdated]);

  useEffect(() => {
    void load();
  }, [load, version, acpVersion]);

  const apply = (s: AcpSessionSnapshot) => {
    seq.current++;
    setSnap(s);
  };

  const summary = state.acpSessions?.find((a) => a.profileId === id);
  const status = snap?.status ?? summary?.status;
  const working = snap?.isWorking ?? summary?.isWorking ?? false;
  const ui = uiState(status, working);
  const rosterCwd = state.roster.find((r) => r.profileId === id)?.cwd ?? null;
  const cwd = snap?.cwd ?? summary?.cwd ?? null;
  const messages = snap?.messages ?? [];
  const permissions = snap?.permissions ?? [];
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant" || m.role === "user")?.role === "assistant";

  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, permissions.length, ui]);

  const act = async (fn: () => Promise<AcpSessionSnapshot>) => {
    try {
      apply(await fn());
      await refresh();
    } catch (e) {
      toast(errText(e), true);
    }
  };

  const start = async () => {
    const dir = (cwdInput ?? rosterCwd ?? snap?.cwd ?? "").trim();
    if (!dir || starting) return;
    setStarting(true);
    setStartError(null);
    try {
      apply(await api.startAcpSession(id, dir, allowTool, effectiveAllowAll));
      stick.current = true;
      await refresh();
    } catch (e) {
      setStartError(errText(e));
    } finally {
      setStarting(false);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      apply(await api.sendAcpPrompt(id, text));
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

  const accentStyle = { "--accent": profile.accent } as CSSProperties;
  const running = ui === "idle" || ui === "working";
  const folder = cwd ?? rosterCwd;
  const canStart = !starting && !!(cwdInput ?? rosterCwd ?? snap?.cwd ?? "").trim();
  const endedWithTranscript = ui === "stopped" && messages.length > 0;
  const startErr = startError ?? snap?.error ?? null;

  const launchFields = (
    <>
      <label className="field launch-field">
        <span className="label">Working directory</span>
        <input
          className="input mono"
          placeholder={DEFAULT_CWD}
          value={cwdInput ?? rosterCwd ?? snap?.cwd ?? ""}
          onChange={(e) => setCwdInput(e.target.value)}
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={effectiveAllowAll} onChange={(e) => setAllowAll(e.target.checked)} />
        <span>
          Allow all actions <span className="hint">(skips all tool, file, and shell approval prompts for this agent)</span>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={allowTool || effectiveAllowAll} disabled={effectiveAllowAll} onChange={(e) => setAllowTool(e.target.checked)} />
        <span>
          Auto-approve <code>groupchait</code> room tool <span className="hint">(other actions stay manual)</span>
        </span>
      </label>
      <button className="btn primary start" disabled={!canStart} onClick={() => void start()}>
        {starting ? <span className="spinner" aria-hidden="true" /> : null}
        {starting ? "Starting…" : endedWithTranscript ? "Restart Copilot ACP Session" : "Start Copilot ACP Session"}
      </button>
    </>
  );

  return (
    <div className="agent-chat" style={accentStyle}>
      <header className="topbar chat-head">
        <div className="row chat-id">
          <Avatar seed={profile.id} accent={profile.accent} size={38} />
          <div>
            <h1>@{profile.displayName}</h1>
            <span className={`state-pill ${ui}`}>
              <i className="dot" />
              {STATE_LABEL[ui]}
            </span>
          </div>
        </div>
        <div className="row chat-actions">
          {running && folder ? (
            <span className="cwd-chip mono" title={folder}>
              <span className="ellipsis">{shortPath(folder, 30)}</span>
              <button className="btn small" onClick={() => setGitCwd(folder)}>
                Diff
              </button>
              <button className="btn small" onClick={() => api.openFolder(folder).catch((e) => toast(errText(e), true))}>
                Open Folder
              </button>
            </span>
          ) : null}
          {ui === "working" ? (
            <button className="btn" onClick={() => act(() => api.cancelAcpTurn(id))}>
              Cancel
            </button>
          ) : null}
          {running ? (
            <button className="btn danger" onClick={() => act(() => api.stopAcpSession(id))}>
              Stop
            </button>
          ) : null}
        </div>
      </header>

      {ui === "stopped" && !endedWithTranscript ? (
        <div className="launch-wrap">
          <section className="card launch enter">
            <Avatar seed={profile.id} accent={profile.accent} size={72} />
            <h2>@{profile.displayName}</h2>
            <p className="muted persona">{profile.personalityPrompt.length > 180 ? `${profile.personalityPrompt.slice(0, 180)}…` : profile.personalityPrompt}</p>
            {startErr ? (
              <div className="banner error" role="alert">
                {startErr}
              </div>
            ) : null}
            {launchFields}
          </section>
        </div>
      ) : (
        <>
          {ui === "starting" ? (
            <div className="banner" role="status">
              <span className="spinner" aria-hidden="true" /> Starting Copilot ACP…{" "}
              <button className="btn small danger" onClick={() => act(() => api.stopAcpSession(id))}>
                Stop / Cancel
              </button>
            </div>
          ) : null}
          {ui === "starting" && startErr ? (
            <div className="banner error" role="alert">
              {startErr}
            </div>
          ) : null}
          <div
            className="chat-thread"
            ref={listRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
          >
            {messages.length === 0 && permissions.length === 0 ? (
              <div className="empty">{ui === "starting" ? "Warming up Copilot…" : "Session ready. Say hello below."}</div>
            ) : null}
            {messages.map((m, i) => {
              if (m.role === "tool") {
                return (
                  <div key={m.id} className="tool-chip enter" title={m.text}>
                    <span aria-hidden="true">🛠</span>
                    <span className="ellipsis">{m.text}</span>
                  </div>
                );
              }
              if (m.role === "system") {
                return (
                  <div key={m.id} className="sys-note muted small enter">
                    {m.text}
                  </div>
                );
              }
              if (m.role === "user") {
                return (
                  <article key={m.id} className="bubble user enter">
                    <div className="bubble-text">{m.text}</div>
                    <div className="muted small bubble-time">{formatTime(m.createdAt)}</div>
                  </article>
                );
              }
              const streaming = working && lastAssistant && i === messages.length - 1;
              const artifacts = streaming ? [] : extractArtifacts(m.text, `@${profile.displayName}`);
              return (
                <article key={m.id} className="bubble agent enter">
                  <Avatar seed={profile.id} accent={profile.accent} size={30} />
                  <div className="bubble-main">
                    <div className="bubble-text">
                      {m.text}
                      {streaming ? <span className="caret" aria-hidden="true" /> : null}
                    </div>
                    <ArtifactChips artifacts={artifacts} onOpenWindow={onOpenWindow} />
                    <div className="muted small bubble-time">{formatTime(m.createdAt)}</div>
                  </div>
                </article>
              );
            })}
            {working && !lastAssistant ? (
              <div className="typing enter" aria-label="Agent is working">
                <i />
                <i />
                <i />
              </div>
            ) : null}
            {permissions.map((p) => (
              <section key={p.requestId} className="perm-card enter" role="group" aria-label={`Permission request: ${p.title}`}>
                <div className="perm-head">
                  <span className="pill soft">Permission needed</span>
                  <b>{p.title}</b>
                </div>
                {p.detail ? <pre className="code perm-detail">{p.detail}</pre> : null}
                <div className="row wrap">
                  {p.options.map((o) => (
                    <button key={o.optionId} className={"btn small" + (o.kind.startsWith("allow") ? " primary" : "")} onClick={() => act(() => api.resolveAcpPermission(id, p.requestId, o.optionId))}>
                      {o.name}
                    </button>
                  ))}
                  <button className="btn small" onClick={() => act(() => api.resolveAcpPermission(id, p.requestId, null))}>
                    Deny / Cancel
                  </button>
                </div>
              </section>
            ))}
          </div>

          {endedWithTranscript ? (
            <section className="card launch ended">
              <b>Session ended</b>
              {startErr ? (
                <div className="banner error" role="alert">
                  {startErr}
                </div>
              ) : null}
              {launchFields}
            </section>
          ) : null}

          {running ? (
            <footer className="composer">
              <textarea
                className="input grow"
                rows={2}
                placeholder={`Message @${profile.displayName}…  Enter to send, Shift+Enter for a new line`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKey}
              />
              <button className="btn primary" disabled={!draft.trim() || sending} onClick={() => void send()}>
                Send
              </button>
            </footer>
          ) : null}
        </>
      )}

      {gitCwd ? <GitDrawer cwd={gitCwd} onClose={() => setGitCwd(null)} onToast={toast} /> : null}
    </div>
  );
}
