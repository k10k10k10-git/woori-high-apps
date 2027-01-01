import { isApplicationName } from "./application";
import { readApplicationDateRange, readApplicationDates } from "./dates";
import { isApplicationId } from "./forms";
import { readInsuranceCiphertext } from "./insuranceCrypto";

export const teacherAttendanceDepartments = ["1부", "2부", "스탭"] as const;
export const teacherAttendanceStatuses = ["전참", "부분참", "불참"] as const;
export const teacherTravelOptions = ["자차 이용", "카풀 필요"] as const;
export const partialScheduleLimit = 160;
export const teacherPartialAttendanceRequired = "부분 참석 날짜, 출발 시간, 이동 수단, 출발지를 모두 입력해 주세요.";

const partialAttendanceFields = ["partialDate", "departureTime", "travel", "departurePlace"] as const;

export function hasTeacherPartialAttendance(answers: Partial<Record<typeof partialAttendanceFields[number], string>>) {
  return partialAttendanceFields.every(field => !!answers[field]?.trim());
}

export function teacherPartialDates(dates: string): string[] {
  const range = readApplicationDateRange(dates);
  if (!range) return readApplicationDates(dates)?.slice(0, 2) ?? [];
  const [first, last] = range;
  return first === last ? [first] : [first, new Date(Date.parse(`${first}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)];
}

function attendanceText(value: unknown) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > partialScheduleLimit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)
    || /\d{6}[\s‐‑–—-]*\d{7}/.test(text.normalize("NFKC")) ? null : text;
}

export function readTeacherAttendanceAnswers(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  const name = typeof fields.name === "string" ? fields.name.trim() : "";
  const status = teacherAttendanceStatuses.find(option => option === fields.status);
  if (!isApplicationName(name) || !status) return null;

  if (!Object.hasOwn(fields, "insuranceConsent")) {
    const bu = teacherAttendanceDepartments.find(department => department === fields.bu);
    const partialSchedule = attendanceText(fields.partialSchedule);
    return bu && partialSchedule !== null && (status === "부분참") === !!partialSchedule
      ? { name, bu, status, partialSchedule } : null;
  }

  const { insuranceConsent, partialDate } = fields;
  const departureTime = attendanceText(fields.departureTime);
  const departurePlace = attendanceText(fields.departurePlace);
  const travel = fields.travel === "" ? "" : teacherTravelOptions.find(option => option === fields.travel);
  const children = typeof fields.childrenCount === "string" ? /^(?:(\d{1,2})\s*명?)?$/.exec(fields.childrenCount.trim()) : null;
  if (typeof insuranceConsent !== "boolean" || status === "불참" || travel === undefined || !children
    || departureTime === null || departurePlace === null || typeof partialDate !== "string"
    || (partialDate && readApplicationDates(partialDate)?.[0] !== partialDate)
    || (status !== "부분참" && (partialDate || departureTime || travel || departurePlace))
    || (departurePlace && !travel)) return null;
  return {
    name, status, partialDate, departureTime, travel, departurePlace,
    childrenCount: children[1] ? String(Number(children[1])) : "", insuranceConsent,
  };
}

export function readTeacherAttendanceResponses(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([id, row]) => {
    const answers = readTeacherAttendanceAnswers(row);
    const submittedAt = row?.submittedAt;
    return isApplicationId(id) && answers && typeof submittedAt === "number" && Number.isFinite(new Date(submittedAt).getTime())
      ? [{
        id, ...answers, submittedAt,
        insuranceSealed: "insuranceConsent" in answers && answers.insuranceConsent
          && Number.isFinite(row.encryptedInsurance?.consentedAt) && !!readInsuranceCiphertext(row.encryptedInsurance),
      }] : [];
  }).sort((a, b) => b.submittedAt - a.submittedAt || a.id.localeCompare(b.id));
}

export type TeacherAttendanceResponse = ReturnType<typeof readTeacherAttendanceResponses>[number];

export function matchTeacherAttendanceResponse(
  response: Pick<TeacherAttendanceResponse, "name" | "bu">,
  teachers: readonly { name: string; bu: string; classKey: string }[],
) {
  const normalize = (name: string) => name.normalize("NFKC").replace(/\s+/g, "");
  const name = normalize(response.name);
  const matches = teachers.filter(teacher => normalize(teacher.name) === name && (!response.bu || response.bu === teacher.bu));
  if (matches.length === 1) return [matches[0].bu, matches[0].classKey].filter(Boolean).join(" ");
  return matches.length ? "동명이인 확인 필요" : "명단에 없음";
}
