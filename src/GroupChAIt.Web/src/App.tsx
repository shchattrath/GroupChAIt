import { useCallback, useState, type CSSProperties } from "react";
import type { AgentDraft, RoomUi } from "./types";
import { AgentChatView, uiState } from "./components/AgentChatView";
import { AgentsView } from "./components/AgentsView";
import { Avatar } from "./components/Avatars";
import { HealthView } from "./components/HealthView";
import { RoomView } from "./components/RoomView";
import { useAppState, useToast } from "./components/common";
import { Appearance } from "./components/Appearance";
import type { AppearanceSettings } from "./theme";

type Tab = "room" | "agents" | "health";
const TABS: { id: Tab; label: string }[] = [
  { id: "room", label: "Room" },
  { id: "agents", label: "Agents" },
  { id: "health", label: "Health" },
];

const NO_DRAFT: AgentDraft = { draft: "", cwd: null, allowTool: false };

export function App({ initialAppearance, appearanceError }: {
  initialAppearance: AppearanceSettings;
  appearanceError: string | null;
}) {
  const [tab, setTab] = useState<Tab>("room");
  const [chatId, setChatId] = useState<string | null>(null);
  const { state, error, live, refresh, version, acpVersions, onSnapshotUpdated } = useAppState(chatId);
  const { show, node } = useToast();
  const [roomUi, setRoomUi] = useState<RoomUi>({ notesOpen: false, target: "everyone", draft: "", noteKey: "", noteText: "" });
  const patchRoom = useCallback((p: Partial<RoomUi>) => setRoomUi((s) => ({ ...s, ...p })), []);
  const [drafts, setDrafts] = useState<Record<string, AgentDraft>>({});
  const patchDraft = useCallback((id: string, p: Partial<AgentDraft>) => setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? NO_DRAFT), ...p } })), []);
  const chatProfile = chatId ? state?.profiles.find((p) => p.id === chatId) : undefined;

  return (
    <div className="shell">
      <nav className="nav">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          GroupChAIt
        </div>
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={!chatProfile && tab === t.id}
              className={"tab" + (!chatProfile && tab === t.id ? " active" : "")}
              onClick={() => {
                setChatId(null);
                setTab(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        {state && state.profiles.length > 0 ? (
          <div className="direct">
            <div className="rail-title">Direct Chats</div>
            {state.profiles.map((p) => {
              const s = state.acpSessions?.find((a) => a.profileId === p.id);
              const ui = uiState(s?.status, s?.isWorking);
              const pending = s?.pendingPermissionCount ?? 0;
              return (
                <button
                  key={p.id}
                  className={"nav-item direct-item" + (chatProfile?.id === p.id ? " active" : "")}
                  style={{ "--accent": p.accent } as CSSProperties}
                  aria-current={chatProfile?.id === p.id ? "page" : undefined}
                  onClick={() => setChatId(p.id)}
                >
                  <Avatar seed={p.id} accent={p.accent} size={24} />
                  <span className="ellipsis grow">@{p.displayName}</span>
                  {pending > 0 ? (
                    <span className="perm-badge" title={`${pending} permission request${pending === 1 ? "" : "s"} waiting`}>
                      !{pending > 1 ? pending : ""}
                    </span>
                  ) : null}
                  <i className={`status-dot ${ui}`} title={ui} />
                </button>
              );
            })}
          </div>
        ) : null}
        <Appearance initial={initialAppearance} initialError={appearanceError} toast={show} />
        <span className={"live" + (live ? " on" : "")} title={live ? "Live" : "Reconnecting…"}>
          <i className="dot" />
          {live ? "Live" : "Offline"}
        </span>
      </nav>
      <main className="view" key={chatProfile ? `chat-${chatProfile.id}` : tab}>
        {!state ? (
          <div className="empty">{error ? `Can't reach the host: ${error}` : "Loading…"}</div>
        ) : chatProfile ? (
          <AgentChatView profile={chatProfile} state={state} version={version} acpVersion={acpVersions[chatProfile.id] ?? 0} saved={drafts[chatProfile.id] ?? NO_DRAFT} onSave={(p) => patchDraft(chatProfile.id, p)} onSnapshotUpdated={onSnapshotUpdated} refresh={refresh} toast={show} />
        ) : tab === "room" ? (
          <RoomView ui={roomUi} onUi={patchRoom} state={state} refresh={refresh} toast={show} />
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
