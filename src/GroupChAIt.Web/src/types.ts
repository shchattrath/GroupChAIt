export interface Profile {
  id: string;
  displayName: string;
  accent: string;
  personalityPrompt: string;
  promptUpdatedAt: string;
  createdAt: string;
  configPath: string;
  configExists: boolean;
  command: string;
  allowToolCommand: string;
}

export interface RosterItem {
  profileId: string;
  name: string;
  accent: string;
  cwd: string | null;
  status: string;
  clientKind: string | null;
  joinedAt: string;
}

export interface EventTarget {
  profileId: string;
  name: string;
  accent: string;
  deliveredAt: string | null;
  acknowledgedAt: string | null;
  acknowledgmentNote: string | null;
}

export interface RoomEvent {
  cursor: number;
  eventId: string;
  authorKind: "human" | "agent";
  authorProfileId: string | null;
  authorName: string;
  authorAccent: string | null;
  authorCwd: string | null;
  kind: "message" | "ping";
  body: string;
  replyToEventId: string | null;
  createdAt: string;
  targets: EventTarget[];
  reactions?: RoomReaction[];
}

export interface RoomReaction {
  eventId: string;
  actorId: string;
  actorName: string;
  emoji: string;
  createdAt: string;
}

export interface RoomNote {
  key: string;
  content: string;
  authorName: string;
  updatedAt: string;
}

export interface AppState {
  hostReady: boolean;
  hostError: string | null;
  pipeName: string | null;
  dbPath: string | null;
  dbSizeBytes: number;
  doorbellInstalled: boolean;
  doorbellPath: string | null;
  roomPaused: boolean;
  pausedProfileIds: string[];
  profiles: Profile[];
  roster: RosterItem[];
  events: RoomEvent[];
  notes: RoomNote[];
  acpSessions: AcpSessionSummary[];
}

export interface Connection {
  configPath: string;
  configExists: boolean;
  command: string;
  allowToolCommand: string;
  clientKind: string;
}

export interface GitSummary {
  isGitRepo: boolean;
  branch: string | null;
  status: string | null;
  diffStat: string | null;
  timedOut?: boolean;
}

export interface ConfigInspect {
  configPath: string;
  exists: boolean;
  command: string;
  allowToolCommand: string;
  redactedJson: string | null;
}

export interface ProfileInput {
  displayName: string;
  accent: string;
  personalityPrompt: string;
}

export type AcpStatus = "starting" | "ready" | "stopped" | "error";

export interface AcpSessionSummary {
  profileId: string;
  status: AcpStatus;
  cwd: string | null;
  isWorking: boolean;
  pendingPermissionCount: number;
  updatedAt: string;
}

export interface AcpChatMessage {
  id: string;
  role: "user" | "assistant" | "tool" | "system";
  text: string;
  createdAt: string;
}

export interface AcpPermissionOption {
  optionId: string;
  name: string;
  kind: string;
}

export interface AcpPendingPermission {
  requestId: string;
  toolCallId: string | null;
  title: string;
  detail: string | null;
  options: AcpPermissionOption[];
  requestedAt: string;
}

export interface AcpSessionSnapshot {
  profileId: string;
  status: AcpStatus;
  cwd: string | null;
  sessionId: string | null;
  isWorking: boolean;
  error: string | null;
  messages: AcpChatMessage[];
  permissions: AcpPendingPermission[];
  startedAt: string | null;
  updatedAt: string;
}
export interface RoomUi {
  notesOpen: boolean;
  target: string;
  draft: string;
  noteKey: string;
  noteText: string;
}

export interface AgentDraft {
  draft: string;
  cwd: string | null;
  allowTool: boolean;
}
