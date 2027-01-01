import { isApplicationName } from "./application";
import { formatApplicationDates, readApplicationDateRange, readApplicationDates } from "./dates";
import { isApplicationId } from "./forms";
import { readInsuranceCiphertext } from "./insuranceCrypto";
import type { LoadableTeacher } from "@/lib/db/students";
import type { TeacherAttendance } from "@/lib/types";

export const teacherAttendanceDepartments = ["1부", "2부", "스탭"] as const;
export const teacherAttendanceStatuses = ["전참", "부분참", "불참"] as const;
export const teacherTravelOptions = ["자차 이용", "카풀 필요"] as const;
export const partialScheduleLimit = 160;
export const teacherPartialAttendanceRequired = "부분 참석 날짜, 출발 시간, 이동 수단, 출발지를 모두 입력해 주세요.";

export const maxCarpoolSeats = 99;
export const teacherCarpoolChoiceRequired = "카풀 운영 가능 여부를 선택해 주세요.";
export const teacherCarpoolSeatsRequired = "탑승 가능 인원을 1명 이상 입력해 주세요.";

export function isCarpoolSeatCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= maxCarpoolSeats;
}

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

type TeacherAttendanceAnswers = {
  name: string;
  status: typeof teacherAttendanceStatuses[number];
  bu?: typeof teacherAttendanceDepartments[number];
  partialSchedule?: string;
  partialDate?: string;
  departureTime?: string;
  travel?: "" | typeof teacherTravelOptions[number];
  departurePlace?: string;
  carpoolAvailable?: boolean;
  carpoolSeats?: number;
  childrenCount?: string;
  insuranceConsent?: boolean;
};

export function readTeacherAttendanceAnswers(value: unknown): TeacherAttendanceAnswers | null {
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

  const { insuranceConsent, partialDate, carpoolAvailable, carpoolSeats } = fields;
  const departureTime = attendanceText(fields.departureTime);
  const departurePlace = attendanceText(fields.departurePlace);
  const travel = fields.travel === "" ? "" : teacherTravelOptions.find(option => option === fields.travel);
  const children = typeof fields.childrenCount === "string" ? /^(?:(\d{1,2})\s*명?)?$/.exec(fields.childrenCount.trim()) : null;
  if (typeof insuranceConsent !== "boolean" || status === "불참" || travel === undefined || !children
    || departureTime === null || departurePlace === null || typeof partialDate !== "string"
    || (partialDate && readApplicationDates(partialDate)?.[0] !== partialDate)
    || (status !== "부분참" && (partialDate || departureTime || travel || departurePlace))
    || (departurePlace && !travel)) return null;
  if ((carpoolAvailable !== undefined && (typeof carpoolAvailable !== "boolean" || status !== "부분참" || travel !== "자차 이용"))
    || (carpoolSeats !== undefined && (carpoolAvailable !== true || !isCarpoolSeatCount(carpoolSeats)))) return null;
  return {
    name, status, partialDate, departureTime, travel, departurePlace,
    ...(typeof carpoolAvailable === "boolean" ? { carpoolAvailable } : {}),
    ...(isCarpoolSeatCount(carpoolSeats) ? { carpoolSeats } : {}),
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
        insuranceSealed: answers.insuranceConsent === true
          && Number.isFinite(row.encryptedInsurance?.consentedAt) && !!readInsuranceCiphertext(row.encryptedInsurance),
      }] : [];
  }).sort((a, b) => b.submittedAt - a.submittedAt || a.id.localeCompare(b.id));
}

export type TeacherAttendanceResponse = ReturnType<typeof readTeacherAttendanceResponses>[number];

const normalizeTeacherName = (name: string) => name.normalize("NFKC").replace(/\s+/g, "");

function teacherMatches<T extends { name: string; bu: string }>(
  response: Pick<TeacherAttendanceResponse, "name" | "bu">,
  teachers: readonly T[],
) {
  const name = normalizeTeacherName(response.name);
  return teachers.filter(teacher => normalizeTeacherName(teacher.name) === name && (!response.bu || response.bu === teacher.bu));
}

export function matchTeacherAttendanceResponse(
  response: Pick<TeacherAttendanceResponse, "name" | "bu">,
  teachers: readonly { name: string; bu: string; classKey: string }[],
) {
  const matches = teacherMatches(response, teachers);
  if (matches.length === 1) return [matches[0].bu, matches[0].classKey].filter(Boolean).join(" ");
  return matches.length ? "동명이인 확인 필요" : "명단에 없음";
}

export type TeacherSheetData = { responses: TeacherAttendanceResponse[]; roster?: LoadableTeacher[] };
export type TeacherAttendanceRow = TeacherAttendance & {
  sheetOnly?: true;
  sheetAttendance?: { status: TeacherAttendance["status"]; arrivalInfo: string; transport: string };
};

export function teacherAttendanceRows(saved: TeacherAttendance[], sheet?: TeacherSheetData): TeacherAttendanceRow[] {
  if (!sheet?.responses.length) return saved;
  const rows: TeacherAttendanceRow[] = [...saved];
  const seen = new Set<string>();
  // readTeacherAttendanceResponses가 제출 시각 내림차순으로 정렬한다. 확실한 동일 교사만 최신 응답을 쓴다.
  for (const response of sheet.responses) {
    const candidates = teacherMatches(response, sheet.roster ?? []);
    const match = candidates.length === 1 ? candidates[0] : undefined;
    if (match && seen.has(match.originKey)) continue;
    if (match) seen.add(match.originKey);
    const status = response.status;
    const arrivalInfo = [response.partialSchedule ?? formatApplicationDates(response.partialDate ?? "", "with-weekday"),
      response.departureTime].filter(Boolean).join(" · ");
    const transport = [response.travel, response.departurePlace].filter(Boolean).join(" · ");
    const stored = match ? teacherMatches(response, saved).filter(t => t.bu === match.bu &&
      (t.originKey === match.originKey || normalizeTeacherName(t.classKey) === normalizeTeacherName(match.classKey))) : [];
    if (stored.length === 1) {
      const index = saved.indexOf(stored[0]);
      rows[index] = { ...stored[0], sheetAttendance: { status, arrivalInfo, transport } };
    } else {
      rows.push({
        id: `teacher-sheet:${response.id}`, sheetOnly: true, name: match?.name ?? response.name,
        bu: match?.bu ?? response.bu ?? "",
        classKey: match?.classKey ?? (!sheet.roster ? "명단 확인 필요" : candidates.length ? "동명이인 확인 필요" : "명단에 없음"),
        status, arrivalInfo, transport, ...(match?.gender ? { gender: match.gender } : {}),
      });
    }
  }
  return rows;
}
