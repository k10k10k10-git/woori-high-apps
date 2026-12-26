const dateFormat = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC" });

export function readApplicationDates(value: string): string[] | null {
  if (!value.trim()) return [];
  const dates = value.split(",").map(date => date.trim());
  if (dates.some(date => {
    if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return true;
    const parsed = new Date(`${date}T00:00:00Z`);
    return !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date;
  })) return null;
  return [...new Set(dates)].sort();
}

export function formatApplicationDates(value: string): string {
  const dates = readApplicationDates(value);
  return dates ? dates.map(date => dateFormat.format(new Date(`${date}T00:00:00Z`))).join(" · ") : value;
}
