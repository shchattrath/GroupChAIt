import { useState } from "react";
import { AgentsView } from "./components/AgentsView";
import { HealthView } from "./components/HealthView";
import { RoomView } from "./components/RoomView";
import { useAppState, useToast } from "./components/common";

type Tab = "room" | "agents" | "health";
const TABS: { id: Tab; label: string }[] = [
  { id: "room", label: "Room" },
  { id: "agents", label: "Agents" },
  { id: "health", label: "Health" },
];

export function App() {
  const { state, error, live, refresh } = useAppState();
  const [tab, setTab] = useState<Tab>("room");
  const { show, node } = useToast();

  return (
    <div className="shell">
      <nav className="nav">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          GroupChAIt
        </div>
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={"tab" + (tab === t.id ? " active" : "")} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <span className={"live" + (live ? " on" : "")} title={live ? "Live" : "Reconnecting…"}>
          <i className="dot" />
          {live ? "Live" : "Offline"}
        </span>
      </nav>
      <main className="view" key={tab}>
        {!state ? (
          <div className="empty">{error ? `Can't reach the host: ${error}` : "Loading…"}</div>
        ) : tab === "room" ? (
          <RoomView state={state} refresh={refresh} toast={show} />
        ) : tab === "agents" ? (
          <AgentsView state={state} refresh={refresh} toast={show} />
        ) : (
          <HealthView state={state} refresh={refresh} toast={show} />
        )}
      </main>
      {node}
    </div>
  );
}
