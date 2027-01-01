import { authenticateWithPending } from "@/features/praise/server/httpAuth";
import { getPraiseAdmin, praiseUnavailable } from "@/features/praise/server/supabaseAdmin";
import { praiseHttp } from "@/features/praise/server/http";
import { rosterStudentsFromClasses } from "@/lib/rosterStudents";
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
    const query = new URL(request.url).searchParams;
    const retreatId = query.get("retreatId") ?? "";
    const validId = /^[A-Za-z0-9_-]{1,128}$/.test(retreatId);
    // 연도는 개인정보가 아니므로 역할과 함께 읽는다. 학생 자료는 역할을 확인한 뒤에만 읽는다.
    const { actor, pending: pendingYear } = await authenticateWithPending(request,
      async () => validId ? getPraiseAdmin().database.get(`retreats/${retreatId}/year`) : null);
    if (!validId || actor.roles.retreat === "none") return { students: {} };
    const database = getPraiseAdmin().database;
    let yearValue: unknown;
    try {
      yearValue = await pendingYear;
    } catch {
      throw praiseUnavailable("retreat_roster_unavailable");
    }
    const year = Number(yearValue);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return { students: {} };
    // 중앙 운영은 기존 수련회 동기화 기능에 전체 원장이 필요하다. 현장·조회 역할만 제한한다.
    const fullRoster = ["superAdmin", "pastor", "adminTeam"].includes(actor.roles.retreat);
    let classes: unknown;
    let retreat: Record<string, unknown>;
    let homerooms: Record<string, string[]>;
    let homeroomsUnavailable = false;
    try {
      // 아래 노드는 현장·조회 역할에게 보일 학생을 고를 때만 쓴다.
      const fields = fullRoster ? [] : ["participants", "groups", "rooms", "cellColors", "partialAttendances"];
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
    const { students, locations } = rosterStudentsFromClasses(classes);
    if (fullRoster) {
      const withTeachers = classes && typeof classes === "object" && !Array.isArray(classes)
        ? Object.fromEntries(Object.entries(classes).map(([classKey, value]) =>
          [classKey, homerooms[classKey] && value && typeof value === "object" ? { ...value, teachers: homerooms[classKey] } : value]))
        : classes;
      // students는 classes에서 그대로 만들 수 있다. 그렇게 받겠다고 한 화면에는 한 번만 보내고, 옛 화면에는 둘 다 보낸다.
      return { year, ...(query.get("students") === "classes" ? { studentsInClasses: true } : { students }), classes: withTeachers,
        ...(homeroomsUnavailable ? { homeroomsUnavailable } : {}) };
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
    const classByKey: Record<string, { teacher?: string; teachers?: string[]; students: Record<string, Student> }> = {};
    for (const key of allowed) {
      const location = locations.get(key);
      if (location) {
        classByKey[location.classKey] ??= {
          teacher: (classes as Record<string, { teacher?: string }>)[location.classKey].teacher,
          ...(homerooms[location.classKey] ? { teachers: homerooms[location.classKey] } : {}),
          students: {},
        };
        classByKey[location.classKey].students[location.studentId] = selectedStudents[key];
      }
    }
    return { year, students: selectedStudents, classes: classByKey, ...(homeroomsUnavailable ? { homeroomsUnavailable } : {}) };
  });
}
