import type { Student } from "./types";

/**
 * 출석부 원장 `classes/{year}`에서 학생을 `{부}_{학생번호}` 키로 모은다.
 * 명단 API와 그 응답을 받는 화면이 함께 쓴다 — 한쪽만 바꾸면 같은 학생의 키가 달라진다.
 */
export function rosterStudentsFromClasses(classes: unknown) {
  const students: Record<string, Student> = {};
  const locations = new Map<string, { classKey: string; studentId: string }>();
  if (!classes || typeof classes !== "object" || Array.isArray(classes)) return { students, locations };
  for (const [classKey, value] of Object.entries(classes)) {
    const match = classKey.match(/^([12])-(\d+)-(\d+)$/);
    const roster = (value as { students?: Record<string, Student> } | null)?.students;
    if (!match || !roster || typeof roster !== "object") continue;
    for (const [studentId, record] of Object.entries(roster)) {
      if (!record || typeof record.name !== "string") continue;
      const key = `${match[1]}_${record.id?.trim() || studentId}`;
      students[key] = { ...record, id: key, buNum: Number(match[1]), grade: Number(match[2]), class: Number(match[3]) };
      locations.set(key, { classKey, studentId });
    }
  }
  return { students, locations };
}
