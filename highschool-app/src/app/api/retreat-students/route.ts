import { authenticatePraiseRequest } from "@/features/praise/server/httpAuth";
import { getPraiseAdmin, praiseUnavailable } from "@/features/praise/server/supabaseAdmin";
import { praiseHttp } from "@/features/praise/server/http";
import { resolveStudentKey } from "@/lib/studentMatcher";
import type { Participant, Student } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 우리틴즈가 원장인 해의 공동 담임. 두 명 이상인 반만 온다. 못 읽으면 null이고 화면은 출석부 담임 한 명만 쓴다. */
async function readHomerooms(year: number): Promise<Record<string, string[]> | null> {
  if (year < 2027) return {};
  const value = await getPraiseAdmin().readRetreatHomeroomNames(year).catch(() => null);
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value).flatMap(([classKey, names]) => {
    const teachers = Array.isArray(names)
      ? names.filter((name): name is string => typeof name === "string").map((name) => name.trim()).filter(Boolean) : [];
    return teachers.length > 1 ? [[classKey, teachers]] : [];
  }));
}

export async function GET(request: Request) {
  return praiseHttp(async () => {
    const actor = await authenticatePraiseRequest(request);
    const retreatId = new URL(request.url).searchParams.get("retreatId") ?? "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(retreatId)
      || actor.roles.retreat === "none") return { students: {} };
    const database = getPraiseAdmin().database;
    let yearValue: unknown;
    try {
      yearValue = await database.get(`retreats/${retreatId}/year`);
    } catch {
      throw praiseUnavailable("retreat_roster_unavailable");
    }
    const year = Number(yearValue);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return { students: {} };
    let classes: unknown;
    let retreat: Record<string, unknown>;
    let homerooms: Record<string, string[]>;
    let homeroomsUnavailable = false;
    try {
      const fields = ["participants", "groups", "rooms", "cellColors", "partialAttendances"];
      const [values, names] = await Promise.all([
        Promise.all([`classes/${year}`, ...fields.map((field) => `retreats/${retreatId}/${field}`)]
          .map((path) => database.get(path))),
        readHomerooms(year),
      ]);
      homerooms = names ?? {};
      homeroomsUnavailable = names === null;
      [classes] = values;
      retreat = Object.fromEntries(fields.map((field, index) => [field, values[index + 1]]));
    } catch {
      throw praiseUnavailable("retreat_roster_unavailable");
    }
    const students: Record<string, Student> = {};
    const classByKey: Record<string, { teacher?: string; teachers?: string[]; students: Record<string, Student> }> = {};
    const classTeacher = new Map<string, string | undefined>();
    const studentClass = new Map<string, { classKey: string; studentId: string }>();
    if (classes && typeof classes === "object" && !Array.isArray(classes)) {
      for (const [classKey, value] of Object.entries(classes)) {
        const match = classKey.match(/^([12])-(\d+)-(\d+)$/);
        const roster = (value as { students?: Record<string, Student> } | null)?.students;
        if (!match) continue;
        classTeacher.set(classKey, (value as { teacher?: string } | null)?.teacher);
        if (!roster || typeof roster !== "object") continue;
        for (const [studentId, record] of Object.entries(roster)) {
          if (!record || typeof record.name !== "string") continue;
          const key = `${match[1]}_${record.id?.trim() || studentId}`;
          students[key] = { ...record, id: key, buNum: Number(match[1]), grade: Number(match[2]), class: Number(match[3]) };
          studentClass.set(key, { classKey, studentId });
        }
      }
    }
    // 중앙 운영은 기존 수련회 동기화 기능에 전체 원장이 필요하다. 현장·조회 역할만 제한한다.
    if (["superAdmin", "pastor", "adminTeam"].includes(actor.roles.retreat)) {
      const withTeachers = classes && typeof classes === "object" && !Array.isArray(classes)
        ? Object.fromEntries(Object.entries(classes).map(([classKey, value]) =>
          [classKey, homerooms[classKey] && value && typeof value === "object" ? { ...value, teachers: homerooms[classKey] } : value]))
        : classes;
      return { year, students, classes: withTeachers, ...(homeroomsUnavailable ? { homeroomsUnavailable } : {}) };
    }
    const allowed = new Set<string>();
    const participants = retreat?.participants;
    if (participants && typeof participants === "object" && !Array.isArray(participants)) {
      for (const participant of Object.values(participants)) {
        if (!participant || typeof participant !== "object") continue;
        const key = resolveStudentKey(participant as Participant, students);
        if (key) allowed.add(key);
      }
    }
    for (const field of ["groups", "rooms"] as const) {
      const records = retreat?.[field];
      if (!records || typeof records !== "object") continue;
      for (const record of Object.values(records)) {
        const ids = (record as { studentIds?: unknown } | null)?.studentIds;
        if (Array.isArray(ids)) ids.forEach((id) => { if (typeof id === "string") allowed.add(id); });
      }
    }
    for (const field of ["partialAttendances", "cellColors"] as const) {
      const records = retreat?.[field];
      if (records && typeof records === "object") Object.keys(records).forEach((key) => allowed.add(key));
    }
    const selectedStudents = Object.fromEntries([...allowed].filter((key) => students[key]).map((key) => {
      const { id, name, num, grade, class: classNumber, buNum } = students[key];
      return [key, { id, name, num: num ?? 0, grade, class: classNumber, buNum,
        birth: "", phone: "", pPhone: "", addr: "", photo: "", school: "" }];
    }));
    for (const key of allowed) {
      const location = studentClass.get(key);
      if (location) {
        classByKey[location.classKey] ??= {
          teacher: classTeacher.get(location.classKey),
          ...(homerooms[location.classKey] ? { teachers: homerooms[location.classKey] } : {}),
          students: {},
        };
        classByKey[location.classKey].students[location.studentId] = selectedStudents[key];
      }
    }
    return { year, students: selectedStudents, classes: classByKey, ...(homeroomsUnavailable ? { homeroomsUnavailable } : {}) };
  });
}
