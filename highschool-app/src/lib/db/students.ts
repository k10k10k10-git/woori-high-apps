import { ref, get, onValue } from "@/lib/rtdb";
import { db } from "../firebase";
import { Student, ClassData } from "../types";
import { paths } from "../paths";
import { parseClassKey } from "../classKey";
import { getRetreatRoster, getSharedRetreatRoster, subscribeRetreatRoster } from "./retreatRoster";

// ── Firebase Students ──────────────────────────────────────

export async function getStudentsByYear(year: number): Promise<Record<string, Student>> {
  const snap = await get(ref(db, paths.classes(year)));
  if (!snap.exists()) return {};

  const result: Record<string, Student> = {};
  const classesData = snap.val() as Record<string, ClassData>;

  Object.entries(classesData).forEach(([classKey, classData]) => {
    // 기존 동작 보존: 이 지점은 원래 가드 없이 NaN을 흘려보냈다 — 스킵하지 않는다
    const parsed = parseClassKey(classKey) ?? { buNum: NaN, grade: NaN, classNum: NaN };
    const buNum = parsed.buNum;   // 부 (1/2)
    const grade = parsed.grade;   // 학년 (1/2/3)
    const cls   = parsed.classNum; // 반 번호

    if (classData.students) {
      Object.entries(classData.students).forEach(([studentId, student]) => {
        // 1부와 2부에 동일한 studentId가 있으므로 부 번호를 앞에 붙여 유니크하게
        const uniqueKey = `${buNum}_${studentId}`;
        result[uniqueKey] = {
          ...student,
          id: uniqueKey,  // 부 prefix 포함한 진짜 고유 ID
          buNum,
          grade,
          class: cls,
        };
      });
    }
  });

  return result;
}

function normalizeStudentsByYear(value: Record<string, ClassData> | null): Record<string, Student> {
  if (!value) return {};
  const result: Record<string, Student> = {};
  Object.entries(value).forEach(([classKey, classData]) => {
    const parsed = parseClassKey(classKey) ?? { buNum: NaN, grade: NaN, classNum: NaN };
    if (!classData.students) return;
    Object.entries(classData.students).forEach(([studentId, student]) => {
      const uniqueKey = `${parsed.buNum}_${studentId}`;
      result[uniqueKey] = {
        ...student,
        id: uniqueKey,
        buNum: parsed.buNum,
        grade: parsed.grade,
        class: parsed.classNum,
      };
    });
  });
  return result;
}

export function subscribeToStudentsByYear(
  year: number,
  callback: (students: Record<string, Student>) => void,
  onError?: (error: Error) => void,
): () => void {
  return onValue(ref(db, paths.classes(year)), (snap) => {
    callback(normalizeStudentsByYear(snap.exists() ? snap.val() as Record<string, ClassData> : null));
  }, onError);
}

/** classes/{year} 전체를 원시 형태로 반환 — 직접 Firebase 접근 대신 사용 */
export async function getClassesByYear(year: number): Promise<Record<string, {
  teacher?: string;
  students?: Record<string, { name: string; num?: number; phone?: string; jang?: boolean }>;
}>> {
  const snap = await get(ref(db, paths.classes(year)));
  return snap.exists() ? snap.val() : {};
}

export function subscribeToClassesByYear(
  year: number,
  callback: (classes: Record<string, { teacher?: string; students?: Record<string, { name: string; num?: number; phone?: string; jang?: boolean }> }>) => void,
  onError?: (error: Error) => void,
): () => void {
  return onValue(ref(db, paths.classes(year)), (snap) => callback(snap.exists() ? snap.val() : {}), onError);
}

/**
 * 수련회 조회 역할은 연결된 학생만, 중앙 운영 역할은 전체 명단을 받는다.
 * 기본은 새로 읽기다. shared는 구독이 가진 명단을 함께 쓰므로 화면에 보이기만 할 때 쓰고 저장의 바탕으로 쓰지 않는다.
 */
export async function getRetreatStudentsByYear(retreatId: string, year: number, options?: { shared?: boolean }): Promise<Record<string, Student>> {
  return (await (options?.shared ? getSharedRetreatRoster : getRetreatRoster)(retreatId, year)).students;
}

export function subscribeToRetreatStudentsByYear(
  retreatId: string, year: number, callback: (students: Record<string, Student>) => void, onError?: (error: Error) => void,
): () => void {
  return subscribeRetreatRoster(retreatId, year, ({ students }) => callback(students), onError);
}

export async function getRetreatClassesByYear(retreatId: string, year: number) {
  return (await getRetreatRoster(retreatId, year)).classes;
}

export function subscribeToRetreatClassesByYear(
  retreatId: string, year: number,
  callback: (classes: Record<string, { teacher?: string; teachers?: string[]; students?: Record<string, Student> }>) => void,
  onError?: (error: Error) => void,
): () => void {
  return subscribeRetreatRoster(retreatId, year, ({ classes }) => callback(classes), onError);
}

export async function getAttendanceByYear(year: number): Promise<Record<string, Record<string, Record<string, string>>>> {
  const snap = await get(ref(db, paths.attendance(year)));
  return snap.exists() ? snap.val() : {};
}

export function subscribeToAttendanceByYear(
  year: number,
  callback: (attendance: Record<string, Record<string, Record<string, string>>>) => void,
  onError?: (error: Error) => void,
): () => void {
  return onValue(ref(db, paths.attendance(year)), (snap) => callback(snap.exists() ? snap.val() : {}), onError);
}

export type AttendanceEventRecord = {
  month?: string | number;
  day?: string | number;
  label?: string;
};

export function subscribeToAttendanceEventsByYear(
  year: number,
  callback: (events: Record<string, AttendanceEventRecord>) => void,
  onError?: (error: Error) => void,
): () => void {
  return onValue(ref(db, paths.events(year)), (snap) => callback(snap.exists() ? snap.val() : {}), onError);
}

// ── Teachers from DB (classes node) ──────────────────────

export interface LoadableTeacher { name: string; bu: string; classKey: string; originKey: string; gender?: "남" | "여"; }
export interface LoadTeachersResult {
  teachers: LoadableTeacher[];
  /** 공동 담임을 읽지 못해 반마다 대표 담임만 담겼다. */
  coTeachersUnavailable?: true;
  hasStaffNode: boolean; // teacherStaff/{year} 존재 여부 — 없으면 공식스탭이 비어 나옴(연도 가드용)
}

/** 출석부 사본에는 대표 담임만 있어 공동 담임은 명단 API에서 받는다(2027년부터, 두 명 이상인 반만). */
async function readCoTeachers(retreatId: string, year: number): Promise<Record<string, string[]> | null> {
  if (year < 2027) return {};
  const roster = await getRetreatRoster(retreatId, year).catch(() => null);
  if (!roster || roster.homeroomsUnavailable) return null;
  return Object.fromEntries(Object.entries(roster.classes).flatMap(([classKey, room]) => room?.teachers ? [[classKey, room.teachers]] : []));
}

export async function loadTeachersFromDB(year: number, retreatId: string): Promise<LoadTeachersResult> {
  const [classSnap, staffSnap, specialSnap, extraSnap, coTeachers] = await Promise.all([
    get(ref(db, paths.classes(year))),
    get(ref(db, paths.teacherStaff(year))),
    get(ref(db, paths.teacherSpecial(year))),
    get(ref(db, paths.teacherExtra(year))),
    readCoTeachers(retreatId, year),
  ]);

  const result: LoadableTeacher[] = [];
  const extraData = extraSnap.exists()
    ? extraSnap.val() as Record<string, Record<string, { title?: string }>>
    : {};

  if (classSnap.exists()) {
    const classesData = classSnap.val() as Record<string, { teacher?: string }>;
    Object.entries(classesData).forEach(([classKey, cd]) => {
      const parsed = parseClassKey(classKey);
      if (!parsed) return;
      const { buNum, grade, classNum: cls } = parsed;
      const extraKey = classKey.replaceAll("-", "_");
      const extra = extraData[String(buNum)]?.[extraKey];
      // 담임 교체 후에도 teacherExtra에는 이전 교사 이름이 남을 수 있다.
      // 새로 불러오는 명단의 이름은 현재 출석부 원장만 사용한다.
      const teacherName = cd.teacher?.trim();
      if (!teacherName) return;
      const names = [...new Set([teacherName, ...(coTeachers?.[classKey] ?? [])])];
      names.forEach((name) => result.push({
        name,
        bu: buNum === 1 ? "1부" : "2부",
        classKey: extra?.title?.trim() || `${grade}학년 ${cls}반`,
        // 반 단위 안정 키 (부-학년-반). 담임이 둘 이상이면 이름까지 넣는다 — 대표 담임은 가나다순이라
        // 공동 담임이 늘면 바뀌고, 반 키만 쓰면 다른 선생님의 참석·배정 기록에 이름이 덮인다.
        originKey: names.length > 1 ? `class:${classKey}:${name}` : `class:${classKey}`,
      }));
    });
  }

  if (specialSnap.exists()) {
    const specialData = specialSnap.val() as Record<string, Array<{ title?: string; name?: string }>>;
    Object.entries(specialData).forEach(([part, list]) => {
      if (!Array.isArray(list)) return;
      list.forEach((teacher, index) => {
        const name = teacher?.name?.trim();
        if (!name) return;
        result.push({
          name,
          bu: part === "1" ? "1부" : "2부",
          classKey: teacher.title?.trim() || "비반담임",
          originKey: `special:${part}:${index}`,
        });
      });
    });
  }

  if (staffSnap.exists()) {
    const staffData = staffSnap.val() as Record<string, { name?: string; title?: string }>;
    Object.entries(staffData).forEach(([staffKey, s]) => {
      if (!s.name) return;
      result.push({
        name: s.name,
        bu: "스탭",
        classKey: s.title || "스탭",
        originKey: `staff:${staffKey}`, // teacherStaff 노드키 = 인물 단위 안정 키
      });
    });
  }

  return {
    ...(coTeachers === null ? { coTeachersUnavailable: true as const } : {}),
    teachers: result.sort((a, b) => a.bu.localeCompare(b.bu) || a.classKey.localeCompare(b.classKey, "ko")),
    hasStaffNode: staffSnap.exists(),
  };
}
