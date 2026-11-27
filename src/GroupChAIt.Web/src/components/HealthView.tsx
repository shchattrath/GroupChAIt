import type { CSSProperties, ReactNode } from "react";
import { api } from "../api";
import type { AppState } from "../types";
import { Avatar } from "./Avatars";
import { StatusPill, errText, formatBytes, formatTime } from "./common";

interface Props {
  state: AppState;
  refresh: () => Promise<void>;
  toast: (text: string, error?: boolean) => void;
}

function Card({ title, children, tone }: { title: string; children: ReactNode; tone?: "ok" | "bad" | "warn" }) {
  return (
    <section className={"card health-card" + (tone ? ` ${tone}` : "")}>
      <div className="label">{title}</div>
      {children}
    </section>
  );
}

export function HealthView({ state, refresh, toast }: Props) {
  const togglePause = async () => {
    try {
      await api.pause(!state.roomPaused, state.pausedProfileIds);
      await refresh();
    } catch (e) {
      toast(errText(e), true);
    }
  };

  return (
    <div className="health enter">
      <header className="topbar">
        <div>
          <h1>Health</h1>
          <div className="muted small">Live status of the local host</div>
        </div>
      </header>
      <div className="cards">
        <Card title="Host" tone={state.hostReady ? "ok" : "bad"}>
          <div className="big">
            <span className={"pill status " + (state.hostReady ? "ready" : "busy")}>
              <i className="dot" />
              {state.hostReady ? "Ready" : "Startup error"}
            </span>
          </div>
          {state.hostError ? <p className="error-text small">{state.hostError}</p> : <p className="muted small">Listening for agents.</p>}
        </Card>
        <Card title="Active workers">
          <div className="value">
            {state.activeWorkerCount ?? 0} / {state.maxActiveWorkers ?? "—"}
          </div>
        </Card>
        <Card title="Named pipe">
          <code className="mono value">{state.pipeName ?? "—"}</code>
        </Card>
        <Card title="SQLite database">
          <div className="value">{formatBytes(state.dbSizeBytes)}</div>
          <code className="mono small muted breakable">{state.dbPath ?? "—"}</code>
        </Card>
        <Card title="Doorbell extension" tone={state.doorbellInstalled ? "ok" : "warn"}>
          <div className="big">
            <span className={"pill status " + (state.doorbellInstalled ? "ready" : "offline")}>
              <i className="dot" />
              {state.doorbellInstalled ? "Installed" : "Not installed"}
            </span>
          </div>
          <code className="mono small muted breakable">{state.doorbellPath ?? "—"}</code>
        </Card>
        <Card title="Room doorbell" tone={state.roomPaused ? "warn" : undefined}>
          <div className="row between">
            <span className={"pill status " + (state.roomPaused ? "busy" : "ready")}>
              <i className="dot" />
              {state.roomPaused ? "Paused" : "Ringing"}
            </span>
            <button className={"switch" + (state.roomPaused ? "" : " on")} role="switch" aria-checked={!state.roomPaused} aria-label="Doorbell active" onClick={() => void togglePause()}>
              <i />
            </button>
          </div>
          <p className="muted small">{state.roomPaused ? "Agents will not be woken until resumed." : "Agents are woken when addressed."}</p>
        </Card>
        {state.mediaProviders && state.mediaProviders.length > 0 ? (
          <Card title="Media providers" tone={state.mediaProviders.some((p) => p.configured) ? "ok" : undefined}>
            <div className="big">
              <span className={"pill status " + (state.mediaProviders.some((p) => p.configured) ? "ready" : "offline")}>
                <i className="dot" />
                {state.mediaProviders.some((p) => p.configured) ? "Configured" : "Not configured"}
              </span>
            </div>
            <p className="muted small">
              {state.mediaProviders
                .map((p) => `${p.providerId} (${p.configured ? "ready" : p.envVar})`)
                .join(" · ")}
            </p>
          </Card>
        ) : null}
      </div>

      <section className="card table-card">
        <div className="label">Connected agents</div>
        {state.roster.length === 0 ? (
          <p className="muted small">No agents connected.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Client</th>
                  <th>Status</th>
                  <th>Working directory</th>
                  <th>Joined at</th>
                </tr>
              </thead>
              <tbody>
                {state.roster.map((r) => (
                  <tr key={r.profileId}>
                    <td>
                      <span className="row tight" style={{ "--accent": r.accent } as CSSProperties}>
                        <Avatar seed={r.profileId} accent={r.accent} size={24} />
                        <b>@{r.name}</b>
                      </span>
                    </td>
                    <td>{r.clientKind ?? "—"}</td>
                    <td>
                      <StatusPill status={r.status} />
                    </td>
                    <td className="mono small">{r.cwd ?? "—"}</td>
                    <td>{formatTime(r.joinedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
