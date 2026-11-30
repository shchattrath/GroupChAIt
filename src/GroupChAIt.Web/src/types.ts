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
  allowAllCommand?: string;
  role?: "lead" | "worker";
  tempPrompt?: string | null;
  allowAllActions?: boolean;
}

export interface McpServer {
  id: string;
  name: string;
  description: string;
  logoUrl: string | null;
  type: "local" | "http";
  enabled: boolean;
  agentIds: string[];
  command: string | null;
  url: string | null;
  argumentCount: number;
  environmentVariableNames: string[];
  headerNames: string[];
}

export interface McpServerInput {
  name: string;
  description: string;
  logoUrl?: string | null;
  type: "local" | "http";
  enabled: boolean;
  agentIds: string[];
  command?: string | null;
  url?: string | null;
  args?: string[];
  environment?: Record<string, string>;
  headers?: Record<string, string>;
}

export interface ProfileProposal {
  id: string;
  kind: "create" | "edit";
  targetProfileId: string | null;
  targetProfileName: string | null;
  proposedByProfileId: string;
  proposedByName: string;
  proposedName: string;
  proposedAccent: string;
  proposedDescription: string;
  proposedPrompt: string;
  currentPrompt: string | null;
  scope: "permanent" | "temporary";
  reason: string;
  status: "pending" | "approved" | "rejected" | "superseded";
  createdAt: string;
}

export interface RosterItem {
  role?: "lead" | "worker";
  hasTempPrompt?: boolean;
  profileId: string;
  name: string;
  accent: string;
  cwd: string | null;
  status: string;
  responding?: boolean;
  clientKind: string | null;
  joinedAt: string;
}

export interface RoomAttachment {
  id: string;
  eventId: string;
  type: string;
  url: string;
  mimeType: string | null;
  title: string | null;
  provider: string | null;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
  metadataJson: string | null;
}

export interface RoomAttachmentInput {
  type: string;
  url: string;
  mimeType?: string | null;
  title?: string | null;
  provider?: string | null;
  previewUrl?: string | null;
  width?: number | null;
  height?: number | null;
  metadataJson?: string | null;
}

export interface MediaSearchItem {
  type: string;
  url: string;
  mimeType: string | null;
  title: string | null;
  provider: string;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
}

export interface MediaSearchResult {
  configured: boolean;
  provider: string | null;
  items: MediaSearchItem[];
  setupHint: string | null;
}

export interface MediaProviderStatus {
  providerId: string;
  attachmentType: string;
  configured: boolean;
  envVar: string;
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
  attachments?: RoomAttachment[];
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
  mediaProviders?: MediaProviderStatus[];
  acpSessions: AcpSessionSummary[];
  proposals?: ProfileProposal[];
  maxActiveWorkers?: number;
  activeWorkerCount?: number;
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
  allowAllActions?: boolean;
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
  allowAll?: boolean;
}
