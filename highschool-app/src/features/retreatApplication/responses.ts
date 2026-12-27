import type { RetreatApplicationRecord } from "./application";
import { isApplicationId } from "./forms";
import { readInsuranceCiphertext, type SavedInsurance } from "./insuranceCrypto";
import type { Participant, Retreat } from "@/lib/types";

export type ApplicationResponse = RetreatApplicationRecord & { insuranceSealed: boolean };
export type ApplicationResponseSheet = { id: string; title: string };
export type RetreatResponseSource =
  | { kind: "application"; sheet: ApplicationResponseSheet }
  | { kind: "google"; sheetId: string; sheetGid: string }
  | { kind: "unavailable"; message: string };

export function readApplicationResponseSheet(id: string, value: unknown): ApplicationResponseSheet | null {
  const form = value as { title?: unknown; deleted?: unknown } | null;
  return isApplicationId(id) && !form?.deleted && typeof form?.title === "string" && form.title.trim()
    ? { id, title: form.title.trim() } : null;
}

export function resolveRetreatResponseSource(
  retreat: Pick<Retreat, "sheetId" | "sheetGid">,
  selectedId: string | null,
  applicationSheets: ApplicationResponseSheet[],
): RetreatResponseSource {
  if (selectedId) {
    const sheet = applicationSheets.find(item => item.id === selectedId);
    return sheet ? { kind: "application", sheet }
      : { kind: "unavailable", message: "연결한 신청서의 응답 시트를 찾을 수 없습니다. 시트 설정에서 다시 선택해 주세요." };
  }
  if (retreat.sheetId) return { kind: "google", sheetId: retreat.sheetId, sheetGid: retreat.sheetGid };
  if (applicationSheets.length === 1) return { kind: "application", sheet: applicationSheets[0] };
  return { kind: "unavailable", message: "우측 상단의 시트 설정에서 신청 응답 시트를 연결해 주세요." };
}

type SavedResponse = Omit<RetreatApplicationRecord, "id"> & { encryptedInsurance?: SavedInsurance };

export function readApplicationResponses(value: unknown): ApplicationResponse[] {
  return Object.entries((value ?? {}) as Record<string, SavedResponse>)
    .filter(([id, response]) => isApplicationId(id) && typeof response?.name === "string"
      && typeof response.submittedAt === "number" && Number.isFinite(new Date(response.submittedAt).getTime()))
    .map(([id, { name, gender, part, grade, classNo, studentPhone, guardianPhone, insurance, notes, consent, submittedAt, encryptedInsurance }]) => ({
      id, name, gender, part, grade, classNo, studentPhone, guardianPhone, insurance, notes, consent, submittedAt,
      insuranceSealed: insurance === "yes" && consent === true
        && Number.isFinite(encryptedInsurance?.consentedAt) && !!readInsuranceCiphertext(encryptedInsurance),
    }));
}

const registeredAtFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "numeric", second: "numeric", hour12: true,
});
const mobile = /^010-\d{4}-\d{4}$/;

export function participantsFromApplicationResponses(rows: ApplicationResponse[], formId?: string): Participant[] {
  return rows.filter(row => row.consent === true && row.name.trim() && /^[12]$/.test(row.part)
    && /^[123]$/.test(row.grade) && /^\d{1,2}$/.test(row.classNo))
    .sort((a, b) => a.submittedAt - b.submittedAt || a.id.localeCompare(b.id))
    .map(row => {
      const phone = mobile.test(row.studentPhone) ? row.studentPhone : null;
      const pPhone = mobile.test(row.guardianPhone) ? row.guardianPhone : null;
      return {
        name: row.name.trim(),
        gender: row.gender,
        bu: `${row.part}부`,
        grade: Number(row.grade),
        class: Number(row.classNo),
        registeredAt: registeredAtFormat.format(row.submittedAt).replace(/\.\s+(오전|오후)/, " $1"),
        phone,
        pPhone,
        ...(formId ? { applicationResponse: { formId, responseId: row.id } } : {}),
        raw: [
          { h: "학생 연락처", v: phone ?? "없음" },
          { h: "보호자 연락처", v: pPhone ?? "" },
          { h: "여행자보험", v: row.insurance === "yes" ? "신청" : "미신청" },
        ],
      };
    });
}
