export type AppearanceMode = "light" | "dark" | "system";
export type ColorScheme = "light" | "dark";
export type AppearanceSettings = { mode: AppearanceMode; accent: string };

export const DEFAULT_APPEARANCE: AppearanceSettings = { mode: "light", accent: "#6366F1" };
export const SURFACES = {
  light: ["#FFFFFF", "#F7F8FA", "#EEF0F5"],
  dark: ["#111827", "#1B2435", "#2A3549"],
} as const;

export function normalizeAccent(value: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(value)) {
    throw new Error("Enter a six-digit hex color, such as #6366F1.");
  }
  return value.toUpperCase();
}

export function parseAppearance(value: unknown): AppearanceSettings {
  if (!value || typeof value !== "object" || !("mode" in value) || !("accent" in value) ||
      (value.mode !== "light" && value.mode !== "dark" && value.mode !== "system") ||
      typeof value.accent !== "string") {
    throw new Error("The saved appearance settings are invalid. Reset appearance to restore defaults.");
  }
  return { mode: value.mode, accent: normalizeAccent(value.accent) };
}

export function resolveScheme(mode: AppearanceMode, systemDark: boolean): ColorScheme {
  return mode === "system" ? (systemDark ? "dark" : "light") : mode;
}

function rgb(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function luminance(hex: string): number {
  const channels = rgb(hex).map((n) => {
    const c = n / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}

export function contrastRatio(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Keep the chosen hue while ensuring text/focus contrast on app and hover surfaces.
export function readableAccent(accent: string, scheme: ColorScheme): string {
  const source = rgb(normalizeAccent(accent));
  const target = scheme === "light" ? 0 : 255;
  for (let step = 0; step <= 100; step++) {
    const color = "#" + source.map((n) =>
      Math.round(n + (target - n) * step / 100).toString(16).padStart(2, "0")).join("");
    if (SURFACES[scheme].every((surface) => contrastRatio(color, surface) >= 4.5)) {
      return color;
    }
  }
  throw new Error("Could not produce a readable accent color.");
}

export function applyAppearance(settings: AppearanceSettings, systemDark: boolean): void {
  const scheme = resolveScheme(settings.mode, systemDark);
  document.documentElement.dataset.theme = scheme;
  document.documentElement.style.setProperty("--ui-accent", settings.accent);
  document.documentElement.style.setProperty("--indigo", readableAccent(settings.accent, scheme));
}
