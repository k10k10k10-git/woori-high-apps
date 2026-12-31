import { isApplicationName } from "./application";
import { isApplicationId } from "./forms";

export const teacherAttendanceDepartments = ["1부", "2부", "스탭"] as const;
export const teacherAttendanceStatuses = ["전참", "부분참", "불참"] as const;
export const partialScheduleLimit = 160;

export function readTeacherAttendanceAnswers(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  const name = typeof fields.name === "string" ? fields.name.trim() : "";
  const bu = teacherAttendanceDepartments.find(department => department === fields.bu);
  const status = teacherAttendanceStatuses.find(option => option === fields.status);
  if (!isApplicationName(name) || !bu || !status || typeof fields.partialSchedule !== "string") return null;

  const partialSchedule = fields.partialSchedule.trim();
  if ((status === "부분참") !== !!partialSchedule || partialSchedule.length > partialScheduleLimit
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(partialSchedule)
    || /\d{6}[\s‐‑–—-]*\d{7}/.test(partialSchedule.normalize("NFKC"))) return null;
  return { name, bu, status, partialSchedule };
}

export function readTeacherAttendanceResponses(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([id, row]) => {
    const answers = readTeacherAttendanceAnswers(row);
    const submittedAt = row?.submittedAt;
    return isApplicationId(id) && answers && typeof submittedAt === "number" && Number.isFinite(new Date(submittedAt).getTime())
      ? [{ id, ...answers, submittedAt }] : [];
  }).sort((a, b) => b.submittedAt - a.submittedAt || a.id.localeCompare(b.id));
}

export type TeacherAttendanceResponse = ReturnType<typeof readTeacherAttendanceResponses>[number];
