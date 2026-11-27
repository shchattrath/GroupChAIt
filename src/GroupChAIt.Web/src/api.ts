import type { AcpSessionSnapshot, AppState, Connection, ConfigInspect, GitSummary, Profile, ProfileInput, RoomNote } from "./types";

export type {
  AcpChatMessage,
  AcpPendingPermission,
  AcpPermissionOption,
  AcpSessionSnapshot,
  AcpSessionSummary,
  AppState,
} from "./types";

async function call<T>(method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method,
    signal,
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
  appearance: (signal?: AbortSignal) => call<unknown>("GET", "/api/settings/appearance", undefined, signal),
  saveAppearance: (settings: import("./theme").AppearanceSettings) =>
    call<unknown>("PUT", "/api/settings/appearance", settings, AbortSignal.timeout(5000)),
  state: () => call<AppState>("GET", "/api/state"),
  send: (body: string, targetProfileIds: string[], replyToEventId?: string) =>
    call<{ eventId: string }>("POST", "/api/room/send", { body, targetProfileIds, replyToEventId }),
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
  regenerate: (id: string) => call<{ profile: Profile; connection: Connection }>("POST", `/api/profiles/${enc(id)}/regenerate`),
  config: (id: string) => call<ConfigInspect>("GET", `/api/profiles/${enc(id)}/config`),
  getAcpSession: (profileId: string) => call<AcpSessionSnapshot>("GET", `/api/acp/${enc(profileId)}`),
  startAcpSession: (profileId: string, cwd: string, allowGroupChaitTool: boolean) =>
    call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/start`, { cwd, allowGroupChaitTool }),
  sendAcpPrompt: (profileId: string, text: string) => call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/prompt`, { text }),
  resolveAcpPermission: (profileId: string, requestId: string, optionId?: string | null) =>
    call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/permission`, { requestId, optionId: optionId ?? null }),
  cancelAcpTurn: (profileId: string) => call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/cancel`),
  stopAcpSession: (profileId: string) => call<AcpSessionSnapshot>("POST", `/api/acp/${enc(profileId)}/stop`),
};
