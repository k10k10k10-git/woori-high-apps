/** Date → "YYYY-MM-DD" (로컬 시간대 기준) — 여러 컴포넌트에 재구현돼 있던 포맷의 단일 원천 */
export function toYMD(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export const DAYS_OF_WEEK = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function getCalendarCells(year: number, month: number): (number | null)[] {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = Array(firstDay).fill(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(day);
  while (cells.length % DAYS_OF_WEEK.length !== 0) cells.push(null);
  return cells;
}
