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

export function formatApplicationDates(value: string): string {
  const format = (date: string) => dateFormat.format(new Date(`${date}T00:00:00Z`));
  const range = readApplicationDateRange(value);
  if (range) return range.map(format).join(" ~ ");
  const dates = readApplicationDates(value);
  return dates ? dates.map(format).join(" · ") : value;
}
