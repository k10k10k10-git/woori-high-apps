import { DAYS_OF_WEEK } from "@/lib/dateFormat";

const dateFormat = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC" });

function isApplicationDate(date: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function readApplicationDates(value: string): string[] | null {
  if (!value.trim()) return [];
  const dates = value.split(",").map(date => date.trim());
  if (!dates.every(isApplicationDate)) return null;
  return [...new Set(dates)].sort();
}

export function readApplicationDateRange(value: string): [string, string] | null {
  const [start, end, extra] = value.split("~").map(date => date.trim());
  return extra === undefined && start && end && start <= end && isApplicationDate(start) && isApplicationDate(end)
    ? [start, end] : null;
}

export function readApplicationStartDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return readApplicationDateRange(value)?.[0] ?? readApplicationDates(value)?.[0] ?? null;
}

export function readApplicationEndDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return readApplicationDateRange(value)?.[1] ?? readApplicationDates(value)?.at(-1) ?? null;
}

export function formatApplicationDates(value: string, style: "numeric" | "with-weekday" = "numeric"): string {
  const format = (iso: string) => {
    const date = new Date(`${iso}T00:00:00Z`);
    if (style === "numeric") return dateFormat.format(date);
    const weekday = DAYS_OF_WEEK[date.getUTCDay()];
    return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일(${weekday === "일" ? "주일" : weekday})`;
  };
  const range = readApplicationDateRange(value);
  if (range) return range.map(format).join(" ~ ");
  const dates = readApplicationDates(value);
  return dates ? dates.map(format).join(" · ") : value;
}
