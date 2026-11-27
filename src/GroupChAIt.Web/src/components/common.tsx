import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import type { AcpSessionSnapshot, AppState, GitSummary } from "../types";

export type StatusKind = "ready" | "busy" | "offline";

export const leadFirst = <T extends { role?: string }>(xs: T[]): T[] => [...xs.filter((x) => x.role === "lead"), ...xs.filter((x) => x.role !== "lead")];

export const Crown = () => (
  <span className="crown" title="Lead agent" aria-label="Lead agent">
    👑
  </span>
);


export function statusKind(status: string | null | undefined): StatusKind {
  const s = (status ?? "").toLowerCase();
  if (s.includes("busy") || s.includes("working")) return "busy";
  if (s.includes("offline") || s.includes("disconnect")) return "offline";
  return "ready";
}

export function StatusPill({ status }: { status: string | null | undefined }) {
  const kind = statusKind(status);
  return (
    <span className={`pill status ${kind}`}>
      <i className="dot" />
      {kind}
    </span>
  );
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const v = n / Math.pow(1024, i);
  return `${i === 0 ? v : v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === today.toDateString() ? time : `${d.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
}

export function shortPath(p: string | null | undefined, max = 34): string {
  if (!p) return "—";
  if (p.length <= max) return p;
  const head = p.slice(0, 3);
  return `${head}…${p.slice(p.length - (max - 4))}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function useToast() {
  const [msg, setMsg] = useState<{ text: string; error: boolean; id: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, error = false) => {
    window.clearTimeout(timer.current);
    setMsg({ text, error, id: Date.now() });
    timer.current = window.setTimeout(() => setMsg(null), error ? 5000 : 2200);
  }, []);
  const node = msg ? (
    <div key={msg.id} className={"toast" + (msg.error ? " error" : "")} role="status">
      {msg.text}
    </div>
  ) : null;
  return { show, node };
}

export function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Loads /api/state and re-fetches whenever the SSE stream reports a change. */
export function useAppState(openProfileId: string | null = null) {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [version, setVersion] = useState(0);
  const [acpVersions, setAcpVersions] = useState<Record<string, number>>({});
  const busy = useRef(false);
  const dirty = useRef(false);
  const openId = useRef(openProfileId);
  openId.current = openProfileId;

  // Keeps the sidebar dot/permission badge live from a chat snapshot without refetching /api/state.
  const onSnapshotUpdated = useCallback((s: AcpSessionSnapshot) => {
    const next = { profileId: s.profileId, status: s.status, cwd: s.cwd, isWorking: s.isWorking, pendingPermissionCount: s.permissions.length, updatedAt: s.updatedAt };
    setState((st) => {
      if (!st) return st;
      const list = st.acpSessions ?? [];
      const found = list.some((a) => a.profileId === s.profileId);
      return { ...st, acpSessions: found ? list.map((a) => (a.profileId === s.profileId ? next : a)) : [...list, next] };
    });
  }, []);

  const refresh = useCallback(async () => {
    if (busy.current) {
      dirty.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        dirty.current = false;
        setState(await api.state());
        setVersion((v) => v + 1);
        setError(null);
      } while (dirty.current);
    } catch (e) {
      setError(errText(e));
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh();
    const es = new EventSource("/api/stream");
    es.onopen = () => {
      setLive(true);
      void refresh();
    };
    let last = 0;
    let timer: number | undefined;
    es.onmessage = (e) => {
      let m: { type?: string; profileId?: string } = {};
      try {
        m = JSON.parse(e.data);
      } catch {
        /* treat as legacy refresh */
      }
      if (m.type === "acp" && m.profileId) {
        // Typed acp events only bump that chat's version; they must not trigger a full /api/state refetch for the open chat.
        const id = m.profileId;
        setAcpVersions((v) => ({ ...v, [id]: (v[id] ?? 0) + 1 }));
        if (id === openId.current || timer !== undefined) return;
        // Background agent: refetch state at most once per second.
        timer = window.setTimeout(() => {
          timer = undefined;
          last = Date.now();
          void refresh();
        }, Math.max(0, 1000 - (Date.now() - last)));
      } else {
        void refresh();
      }
    };
    es.onerror = () => setLive(false);
    return () => {
      window.clearTimeout(timer);
      es.close();
    };
  }, [refresh]);

  return { state, error, live, refresh, version, acpVersions, onSnapshotUpdated };
}

export function ConfirmButton({ label, confirmLabel, onConfirm, className = "btn", ariaLabel, disabled, title }: { label: string; confirmLabel: string; onConfirm: () => void; className?: string; ariaLabel?: string; disabled?: boolean; title?: string }) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="row tight">
      <button type="button" className="btn danger" onClick={() => { setArmed(false); onConfirm(); }}>
        {confirmLabel}
      </button>
      <button type="button" className="btn" onClick={() => setArmed(false)}>
        Cancel
      </button>
    </span>
  ) : (
    <button type="button" className={className} aria-label={ariaLabel} disabled={disabled} title={title} onClick={() => setArmed(true)}>
      {label}
    </button>
  );
}

export function Drawer({ title, subtitle, onClose, children }: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={onClose}>
      <aside className="drawer" role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <div className="muted small">{subtitle}</div> : null}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  );
}

export function GitDrawer({ cwd, onClose, onToast }: { cwd: string; onClose: () => void; onToast: (t: string, err?: boolean) => void }) {
  const [sum, setSum] = useState<GitSummary | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    api
      .gitSummary(cwd)
      .then((s) => !off && setSum(s))
      .catch((e) => !off && setErr(errText(e)));
    return () => {
      off = true;
    };
  }, [cwd]);

  const open = async () => {
    try {
      await api.openFolder(cwd);
    } catch (e) {
      onToast(errText(e), true);
    }
  };

  return (
    <Drawer title="Workspace" subtitle={<code>{cwd}</code>} onClose={onClose}>
      <div className="row">
        <button className="btn" onClick={open}>
          Open Folder
        </button>
      </div>
      {err ? <p className="error-text">{err}</p> : null}
      {!sum && !err ? <p className="muted">Reading git state…</p> : null}
      {sum && !sum.isGitRepo && !sum.timedOut ? <p className="muted">Not a git repository.</p> : null}
      {sum?.timedOut ? <p className="error-text">Git timed out. The working tree state could not be read.</p> : null}
      {sum?.isGitRepo && !sum.timedOut ? (
        <>
          <section className="block">
            <h3>Branch</h3>
            <code className="chip-code">{sum.branch || "(detached)"}</code>
          </section>
          <section className="block">
            <h3>git status</h3>
            <pre className="code">{sum.status?.trim() || "Working tree clean"}</pre>
          </section>
          <section className="block">
            <h3>git diff --stat</h3>
            <pre className="code">{sum.diffStat?.trim() || "No unstaged changes"}</pre>
          </section>
        </>
      ) : null}
    </Drawer>
  );
}
