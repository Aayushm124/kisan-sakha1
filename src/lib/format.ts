let locale = "en-IN";

/** Set by the language provider, so dates follow the site language. */
export function setFormatLocale(next: string) {
  locale = next;
}

export const formatRupees = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;

export const formatPct = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;

export type Trend = "up" | "down" | "neutral";

export const trendOf = (changePct: number | null): Trend =>
  changePct === null || Math.abs(changePct) < 0.05 ? "neutral" : changePct > 0 ? "up" : "down";

/** "2026-12-01" -> "1 Dec 2026", read as a calendar date with no timezone shift. */
export function formatDate(isoDate: string, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

/** "3 hours ago", "2 days ago" */
export function timeAgo(isoTimestamp: string, now = Date.now()) {
  const seconds = Math.round((new Date(isoTimestamp).getTime() - now) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return rtf.format(0, "second");
}

/** "Today", "Yesterday", "5 days ago" for a listing's posting time. */
export function postedAgo(iso: string, now = Date.now()) {
  const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const text = rtf.format(-Math.max(0, days), "day");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
