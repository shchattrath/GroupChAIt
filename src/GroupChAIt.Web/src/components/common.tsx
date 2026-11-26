import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import type { AppState, GitSummary } from "../types";

export type StatusKind = "ready" | "busy" | "offline";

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
export function useAppState() {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [version, setVersion] = useState(0);
  const busy = useRef(false);
  const dirty = useRef(false);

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
    es.onmessage = () => void refresh();
    es.onerror = () => setLive(false);
    return () => es.close();
  }, [refresh]);

  return { state, error, live, refresh, version };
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
      {sum && !sum.isGitRepo ? <p className="muted">Not a git repository.</p> : null}
      {sum?.isGitRepo ? (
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
