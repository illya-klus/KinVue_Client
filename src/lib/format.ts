/** Small, pure presentation helpers shared by pages. No network, no state. */

export function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Stable "R G B" tone for a film without artwork (no poster URL in the API). */
export function toneFor(id: string): string {
  const hue = hash(id) % 360;
  // HSL(hue, 45%, 52%) to RGB, kept in the mid range so text over it stays legible.
  const s = 0.45,
    l = 0.52;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)).join(" ");
}

export function avatarColor(id: string): string {
  return `hsl(${hash(id) % 360} 38% 70%)`;
}

export function initialsOf(name: string): string {
  // First letter or digit of each word; emoji are skipped and whole code
  // points are kept, so "Олена 🎬" gives "О", not half a surrogate pair.
  const letters = name
    .trim()
    .split(/[\s_.-]+/)
    .map((part) => Array.from(part).find((ch) => /[\p{L}\p{N}]/u.test(ch)) ?? "")
    .join("");
  return (Array.from(letters).slice(0, 2).join("") || "?").toUpperCase();
}

/** 0:00 / 1:02:03 clock for film positions. */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function runtime(durationSeconds?: number | null): string | null {
  if (!durationSeconds || durationSeconds <= 0) return null;
  const minutes = Math.round(durationSeconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
});
const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

export function nightLabel(iso: string, now = new Date()): {
  time: string;
  day: string;
} {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return { time: "—", day: "" };
  const sameDay = date.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const day = sameDay
    ? "Today"
    : date.toDateString() === tomorrow.toDateString()
      ? "Tomorrow"
      : dayFormat.format(date);
  return { time: timeFormat.format(date), day };
}

export function relativeTime(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const minutes = Math.round((now - t) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return dayFormat.format(new Date(t));
}

/** `datetime-local` value in the user's local time (the input has no zone). */
export function localDateTimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Only same-origin relative paths are allowed as post-login destinations. */
export function safeReturnTo(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}

