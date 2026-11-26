import { useSyncExternalStore, type ReactNode } from "react";

export const AVATAR_IDS = ["cat", "fox", "owl", "bot", "sprout", "bear", "ghost", "spark"] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

const INK = "#161E2E";
const SOFT = "#FFFFFF";
const BLUSH = "#F9A8B8";

const eyes = (y: number, dx = 4.2, r = 1.6) => (
  <>
    <circle cx={20 - dx} cy={y} r={r} fill={INK} />
    <circle cx={20 + dx} cy={y} r={r} fill={INK} />
  </>
);

const art: Record<AvatarId, (c: string) => ReactNode> = {
  cat: (c) => (
    <>
      <path d="M9.5 18 10.5 7.5 18 13.2Z M30.5 18 29.5 7.5 22 13.2Z" fill={c} />
      <ellipse cx="20" cy="22.5" rx="11.5" ry="9.5" fill={c} />
      {eyes(21.5)}
      <path d="M18.8 25 21.2 25 20 26.4Z" fill={BLUSH} />
      <path d="M8 23 14 24 M8 27 14 25.8 M32 23 26 24 M32 27 26 25.8" stroke={SOFT} strokeWidth="1" strokeLinecap="round" />
    </>
  ),
  fox: (c) => (
    <>
      <path d="M7.5 10 16 15.5H24L32.5 10 31 25Q20 35 9 25Z" fill={c} />
      <path d="M13 25Q20 21 27 25Q20 33.5 13 25Z" fill={SOFT} />
      {eyes(21, 5.6)}
      <circle cx="20" cy="26.2" r="1.5" fill={INK} />
    </>
  ),
  owl: (c) => (
    <>
      <path d="M9.5 13 11 6.5 17 11.5Z M30.5 13 29 6.5 23 11.5Z" fill={c} />
      <rect x="8.5" y="9.5" width="23" height="24" rx="11.5" fill={c} />
      <circle cx="15" cy="19.5" r="5" fill={SOFT} />
      <circle cx="25" cy="19.5" r="5" fill={SOFT} />
      <circle cx="15.4" cy="19.8" r="2.2" fill={INK} />
      <circle cx="24.6" cy="19.8" r="2.2" fill={INK} />
      <path d="M18.2 24.5 21.8 24.5 20 27.5Z" fill="#F59E0B" />
    </>
  ),
  bot: (c) => (
    <>
      <path d="M20 8.5V13" stroke={c} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="20" cy="7.5" r="2" fill={c} />
      <rect x="8" y="13" width="24" height="19" rx="5.5" fill={c} />
      <rect x="11.5" y="17.5" width="17" height="8.5" rx="4.2" fill={SOFT} />
      <circle cx="16" cy="21.8" r="1.7" fill={INK} />
      <circle cx="24" cy="21.8" r="1.7" fill={INK} />
      <path d="M17.5 29.2H22.5" stroke={SOFT} strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  sprout: (c) => (
    <>
      <path d="M20 14C20 9 17 6.5 12 6.5 12 11.5 14.5 14 20 14Z" fill={c} fillOpacity=".7" />
      <path d="M20 14C20 9.5 23 7 28 7 28 12 25.5 14 20 14Z" fill={c} />
      <circle cx="20" cy="24" r="10.5" fill={c} />
      {eyes(23.2, 4.4)}
      <path d="M17.8 27C19 28.4 21 28.4 22.2 27" stroke={INK} strokeWidth="1.2" strokeLinecap="round" fill="none" />
      <circle cx="13.6" cy="26.4" r="1.7" fill={BLUSH} fillOpacity=".8" />
      <circle cx="26.4" cy="26.4" r="1.7" fill={BLUSH} fillOpacity=".8" />
    </>
  ),
  bear: (c) => (
    <>
      <circle cx="11.5" cy="12.5" r="4.6" fill={c} />
      <circle cx="28.5" cy="12.5" r="4.6" fill={c} />
      <circle cx="20" cy="22" r="11.5" fill={c} />
      <ellipse cx="20" cy="25.5" rx="5.4" ry="4.2" fill={SOFT} />
      {eyes(19.8, 5.2)}
      <ellipse cx="20" cy="24" rx="1.8" ry="1.3" fill={INK} />
    </>
  ),
  ghost: (c) => (
    <>
      <path d="M9.5 32V19.5a10.5 10.5 0 0 1 21 0V32l-3.5-3-3.5 3-3.5-3-3.5 3-3.5-3Z" fill={c} />
      {eyes(19.5, 4.2, 1.9)}
      <ellipse cx="20" cy="24.5" rx="1.7" ry="2.1" fill={INK} />
      <circle cx="13.5" cy="23.5" r="1.7" fill={BLUSH} fillOpacity=".8" />
      <circle cx="26.5" cy="23.5" r="1.7" fill={BLUSH} fillOpacity=".8" />
    </>
  ),
  spark: (c) => (
    <>
      <path d="M20 5.5C21.3 14 26 18.7 34.5 20 26 21.3 21.3 26 20 34.5 18.7 26 14 21.3 5.5 20 14 18.7 18.7 14 20 5.5Z" fill={c} />
      <circle cx="18" cy="20" r="1.2" fill={INK} />
      <circle cx="22" cy="20" r="1.2" fill={INK} />
      <circle cx="31" cy="9" r="1.6" fill={c} fillOpacity=".6" />
    </>
  ),
};

const STORE_KEY = "groupchait.avatars.v1";
const listeners = new Set<() => void>();
let cache: Record<string, AvatarId> | null = null;
let version = 0;

function load(): Record<string, AvatarId> {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Record<string, AvatarId>;
  } catch {
    cache = {};
  }
  return cache;
}

function hashAvatar(seed: string): AvatarId {
  let h = 5381;
  for (let i = 0; i < seed.length; i++) h = ((h << 5) + h + seed.charCodeAt(i)) >>> 0;
  return AVATAR_IDS[h % AVATAR_IDS.length] ?? "cat";
}

export function getAvatarId(seed: string): AvatarId {
  const saved = load()[seed];
  return saved && AVATAR_IDS.includes(saved) ? saved : hashAvatar(seed);
}

export function setAvatarId(seed: string, id: AvatarId): void {
  const next = { ...load(), [seed]: id };
  cache = next;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: keep in-memory choice */
  }
  version++;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function Avatar({ seed, accent, size = 32, avatar }: { seed: string; accent: string; size?: number; avatar?: AvatarId }) {
  useSyncExternalStore(subscribe, () => version);
  const id = avatar ?? getAvatarId(seed);
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={`${id} avatar`}>
      <circle cx="20" cy="20" r="20" fill={accent} fillOpacity=".14" />
      {art[id](accent)}
    </svg>
  );
}

export function AvatarPicker({ value, accent, onChange }: { value: AvatarId; accent: string; onChange: (id: AvatarId) => void }) {
  return (
    <div className="avatar-grid" role="radiogroup" aria-label="Avatar">
      {AVATAR_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === value}
          title={id}
          className={"avatar-choice" + (id === value ? " selected" : "")}
          style={{ "--accent": accent } as React.CSSProperties}
          onClick={() => onChange(id)}
        >
          <Avatar seed={id} accent={accent} size={40} avatar={id} />
        </button>
      ))}
    </div>
  );
}

