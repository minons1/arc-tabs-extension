// ─── Types ───────────────────────────────────────────────────────────
export interface TabRecord {
  tabId: number;
  url: string;
  domain: string;
  title: string;
  lastActive: number; // timestamp ms
  favIconUrl?: string;
}

export interface DomainKeepList {
  [domain: string]: boolean;
}

export type OperatingMode = "off" | "manual" | "auto";

export type ListDensity = "comfy" | "compact" | "tiny";

export interface ArcSettings {
  inactivityMinutes: number;
  checkIntervalMinutes: number;
  accentColor: string;
  mode: OperatingMode;
  density?: ListDensity;
  awayMinutes?: number; // auto mode: clean up after being away this long (0 = never)
}

export interface AccentColorOption {
  name: string;
  value: string;   // deep tone for text and icons (stored in settings)
  soft: string;    // pastel fill behind it
  legacy?: string; // value saved by versions before the pastel redesign
}

export const ACCENT_COLORS: AccentColorOption[] = [
  { name: "Violet", value: "#6b57d6", soft: "#ece6ff", legacy: "#8b5cf6" },
  { name: "Rose",   value: "#b23e74", soft: "#ffe4ef", legacy: "#f472b6" },
  { name: "Sky",    value: "#2f6bae", soft: "#dff0ff", legacy: "#38bdf8" },
  { name: "Mint",   value: "#2f7a55", soft: "#ddf3e8", legacy: "#34d399" },
  { name: "Peach",  value: "#a8521c", soft: "#ffe8d9", legacy: "#fb923c" },
  { name: "Coral",  value: "#b0473c", soft: "#ffe2dc", legacy: "#f87171" },
];

export const DEFAULT_SETTINGS: ArcSettings = {
  inactivityMinutes: 12 * 60, // 12 hours
  checkIntervalMinutes: 5,    // 5 minutes
  accentColor: "#6b57d6",     // Violet
  mode: "manual",
  density: "comfy",
  awayMinutes: 60,
};

export const STORAGE_KEY_TABS = "arc_tabs";
export const STORAGE_KEY_KEEP = "arc_keep_list";
export const STORAGE_KEY_SETTINGS = "arc_settings";
export const ALARM_NAME = "arc-tab-check";
export const STORAGE_KEY_AWAY = "arc_away_since";
export const STORAGE_KEY_LAST_TICK = "arc_last_tick";
export const IDLE_DETECTION_SECONDS = 300;

// ─── Inactivity presets ──────────────────────────────────────────────
export const INACTIVITY_PRESETS = [
  { label: "30 min", value: 30 },
  { label: "1 hour", value: 60 },
  { label: "2 hours", value: 120 },
  { label: "6 hours", value: 360 },
  { label: "12 hours", value: 720 },
  { label: "24 hours", value: 1440 },
  { label: "48 hours", value: 2880 },
];

// ─── Helpers ─────────────────────────────────────────────────────────
export function getDomain(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function isChromeUrl(url: string): boolean {
  return (
    !url ||
    url.startsWith("chrome://") ||
    url.startsWith("chrome-extension://") ||
    url.startsWith("brave://") ||
    url.startsWith("edge://") ||
    url.startsWith("about:")
  );
}

export function formatInactivityLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  if (hours < 24) return `${hours} hour${hours > 1 ? "s" : ""}`;
  const days = hours / 24;
  return `${days} day${days > 1 ? "s" : ""}`;
}
