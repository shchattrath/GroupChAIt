import type { AppState, Connection, ConfigInspect, GitSummary, Profile, ProfileInput, RoomNote } from "./types";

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
  send: (body: string, targetProfileIds: string[], replyToEventId?: string) =>
    call<{ eventId: string }>("POST", "/api/room/send", { body, targetProfileIds, replyToEventId }),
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
};
