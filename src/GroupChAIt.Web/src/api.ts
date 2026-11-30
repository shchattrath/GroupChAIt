import type {
  AcpSessionSnapshot,
  AppState,
  Connection,
  ConfigInspect,
  GitSummary,
  MediaSearchResult,
  McpServer,
  McpServerInput,
  Profile,
  ProfileInput,
  ProfileProposal,
  RoomAttachmentInput,
  RoomNote,
} from "./types";

export type {
  AcpChatMessage,
  AcpPendingPermission,
  AcpPermissionOption,
  AcpSessionSnapshot,
  AcpSessionSummary,
  AppState,
} from "./types";

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error;
    throw new Error(msg ?? `Request failed (${res.status})`);
  }
  return data as T;
}

const enc = encodeURIComponent;

export const api = {
  state: () => call<AppState>("GET", "/api/state"),
  send: (body: string, targetProfileIds: string[], replyToEventId?: string, attachments?: RoomAttachmentInput[]) =>
    call<{ eventId: string }>("POST", "/api/room/send", {
      body,
      clientMessageId: crypto.randomUUID(),
      targetProfileIds,
      replyToEventId,
      attachments,
    }),
  searchMedia: (type: string, query: string, limit = 8) =>
    call<MediaSearchResult>("GET", `/api/media/search?type=${enc(type)}&q=${enc(query)}&limit=${limit}`),
  reactToEvent: (eventId: string, emoji: string) => call<unknown>("POST", "/api/room/react", { eventId, emoji }),
  setNote: (key: string, content: string) => call<RoomNote>("POST", "/api/room/notes", { key, content }),
  deleteNote: (key: string) => call<{ deleted: boolean }>("DELETE", `/api/room/notes/${enc(key)}`),
  pause: (roomPaused: boolean, pausedProfileIds: string[]) =>
    call<{ roomPaused: boolean; pausedProfileIds: string[] }>("POST", "/api/room/pause", { roomPaused, pausedProfileIds }),
  gitSummary: (cwd: string) => call<GitSummary>("GET", `/api/workspace/git-summary?cwd=${enc(cwd)}`),
  openFolder: (cwd: string) => call<{ opened: boolean }>("POST", "/api/workspace/open", { cwd }),
  createProfile: (input: ProfileInput) => call<{ profile: Profile; connection: Connection }>("POST", "/api/profiles", input),
  updateProfile: (id: string, input: ProfileInput) =>
    call<{ profile: Profile; connection: Connection }>("PUT", `/api/profiles/${enc(id)}`, input),
  deleteProfile: (id: string) => call<{ deleted: boolean }>("DELETE", `/api/profiles/${enc(id)}`),
  proposals: () => call<ProfileProposal[]>("GET", "/api/proposals"),
  approveProposal: (id: string, body: { name?: string; accent?: string; prompt?: string; cwd?: string; allowGroupChaitTool?: boolean; allowAllActions?: boolean }) =>
    call<{ proposal: ProfileProposal; profile: Profile; launched: boolean; launchNotice: string | null }>("POST", `/api/proposals/${enc(id)}/approve`, body),
  rejectProposal: (id: string) => call<{ proposal: ProfileProposal }>("POST", `/api/proposals/${enc(id)}/reject`),
  clearTempPrompt: (id: string) => call<{ profile: Profile }>("POST", `/api/profiles/${enc(id)}/clear-temp`),
  saveSettings: (maxActiveWorkers: number) => call<{ maxActiveWorkers: number }>("POST", "/api/settings", { maxActiveWorkers }),
  regenerate: (id: string) => call<{ profile: Profile; connection: Connection }>("POST", `/api/profiles/${enc(id)}/regenerate`),
  config: (id: string) => call<ConfigInspect>("GET", `/api/profiles/${enc(id)}/config`),
  mcpServers: () => call<McpServer[]>("GET", "/api/mcp/servers"),
  saveMcpServer: (id: string, input: McpServerInput) =>
    call<McpServer>("PUT", `/api/mcp/servers/${enc(id)}`, input),
  deleteMcpServer: (id: string) =>
    call<{ deleted: boolean }>("DELETE", `/api/mcp/servers/${enc(id)}`),
  getAcpSession: (profileId: string) => call<AcpSessionSnapshot>("GET", `/api/acp/${enc(profileId)}`),
  startAcpSession: (profileId: string, cwd: string, allowGroupChaitTool: boolean, allowAllActions?: boolean) =>
    call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/start`, { cwd, allowGroupChaitTool, allowAllActions }),
  sendAcpPrompt: (profileId: string, text: string) => call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/prompt`, { text }),
  resolveAcpPermission: (profileId: string, requestId: string, optionId?: string | null) =>
    call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/permission`, { requestId, optionId: optionId ?? null }),
  cancelAcpTurn: (profileId: string) => call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/cancel`),
  stopAcpSession: (profileId: string) => call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/stop`),
};
