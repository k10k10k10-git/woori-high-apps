import { makeAppKey, STAFF_BU } from "./applicant";
import { parseClassKey } from "./classKey";
import type { Application, ApplicationPrivate, ClassInfo, StaffPerson } from "./types";
import { uniqueRosterStudent } from "@/lib/rosterIdentity";

export type RosterContact = {
  phone?: string;
  parentPhone?: string;
};

/** 학생·스탭 원장의 연락처를 신청 appKey 기준으로 묶는다. 원장 데이터는 읽기 전용이다. */
export function buildRosterContactMap(classes: ClassInfo[], staff: StaffPerson[], applications: Application[] = []): Record<string, RosterContact> {
  const result: Record<string, RosterContact> = {};
  for (const classInfo of classes) {
    const parsed = parseClassKey(classInfo.classKey);
    if (!parsed) continue;
    for (const [studentId, student] of Object.entries(classInfo.students)) {
      result[makeAppKey(parsed.bu, studentId)] = {
        ...(student.phone?.trim() ? { phone: student.phone.trim() } : {}),
        ...(student.pphone?.trim() ? { parentPhone: student.pphone.trim() } : {}),
      };
    }
  }
  for (const person of staff) {
    result[makeAppKey(STAFF_BU, person.staffId)] = {
      ...(person.phone?.trim() ? { phone: person.phone.trim() } : {}),
    };
  }
  const classesByKey = Object.fromEntries(classes.map(c => [c.classKey, c]));
  for (const app of applications) {
    if (app.bu === STAFF_BU || !app.personId) continue;
    const student = uniqueRosterStudent(classesByKey, app.personId);
    // 같은 과거 키를 다른 학생이 쓰는 경우에도 연락처를 잘못 연결하지 않는다.
    result[app.id] = student ? {
      ...(student.phone?.trim() ? { phone: student.phone.trim() } : {}),
      ...(student.pphone?.trim() ? { parentPhone: student.pphone.trim() } : {}),
    } : {};
  }
  return result;
}

/** 신청서에서 수정한 값이 있으면 우선하고, 없으면 현재 원장값을 그대로 보여준다. */
export function resolvedContact(
  privateValue: ApplicationPrivate | undefined,
  rosterValue: RosterContact | undefined,
): RosterContact {
  return {
    phone: privateValue?.phone?.trim() || rosterValue?.phone?.trim() || "",
    parentPhone: privateValue?.parentPhone?.trim() || rosterValue?.parentPhone?.trim() || "",
  };
}

/** 명단용 연락처 자료가 모두 왔는지. 실패한 자료가 하나라도 있으면 failed다. */
export type RosterContactStatus = "loading" | "ready" | "failed";

const EMPTY_CONTACT_LABELS: Record<RosterContactStatus, string> = {
  loading: "불러오는 중",
  ready: "연락처 없음",
  failed: "연락처 확인 못 함",
};

/** 자료가 다 오기 전에는 번호도 '연락처 없음'도 보이지 않는다. 신청서 수정값이 원장값보다 늦게 오면 옛 번호가 먼저 보이기 때문이다. */
export function rosterContactView(
  status: RosterContactStatus,
  privateValue: ApplicationPrivate | undefined,
  rosterValue: RosterContact | undefined,
): RosterContact & { emptyLabel: string } {
  return { ...(status === "loading" ? {} : resolvedContact(privateValue, rosterValue)), emptyLabel: EMPTY_CONTACT_LABELS[status] };
}

/** 원장 기본값과 같은 값은 복사 저장하지 않는다. 이후 원장 변경을 실시간으로 따라가기 위함이다. */
export function contactOverrideValue(input: string, rosterDefault?: string): string {
  const value = input.trim();
  return value === (rosterDefault?.trim() ?? "") ? "" : value;
}
