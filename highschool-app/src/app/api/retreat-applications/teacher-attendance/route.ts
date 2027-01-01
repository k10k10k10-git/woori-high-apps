import { praiseJson, praiseResponse } from "@/features/praise/server/http";
import { getPraiseAdmin } from "@/features/praise/server/supabaseAdmin";
import { PraiseDomainError } from "@/features/praise/server/validation";
import { isApplicationId, isRetreatId, teacherAttendanceResponsesPath } from "@/features/retreatApplication/forms";
import type { InsuranceCiphertext } from "@/features/retreatApplication/insuranceCrypto";
import { insuranceSettings, validInsuranceForKey } from "@/features/retreatApplication/insuranceSettings";
import { getPublishedForm } from "@/features/retreatApplication/settings";
import {
  hasTeacherPartialAttendance, readTeacherAttendanceAnswers, teacherCarpoolChoiceRequired, teacherCarpoolSeatsRequired,
  teacherPartialAttendanceRequired, teacherPartialDates,
} from "@/features/retreatApplication/teacherAttendance";

export const runtime = "nodejs";

function sameResponse(value: unknown, answers: NonNullable<ReturnType<typeof readTeacherAttendanceAnswers>>, insurance: InsuranceCiphertext | null) {
  const saved = (value as { encryptedInsurance?: InsuranceCiphertext } | null)?.encryptedInsurance;
  return JSON.stringify(readTeacherAttendanceAnswers(value)) === JSON.stringify(answers)
    && saved?.keyId === insurance?.keyId && saved?.ciphertext === insurance?.ciphertext;
}

export async function POST(request: Request) {
  try {
    const payload = await praiseJson(request, 4096) as {
      id?: unknown; retreatId?: unknown; formId?: unknown; answers?: unknown; insurance?: unknown;
    } | null;
    const { id, retreatId, formId, answers: draft, insurance } = payload ?? {};
    const answers = readTeacherAttendanceAnswers(draft);
    if (!isApplicationId(id) || !isRetreatId(retreatId) || !isApplicationId(formId) || !answers
      || Object.keys(payload ?? {}).some(key => !["id", "retreatId", "formId", "answers", "insurance"].includes(key))
      || Object.keys(draft as object).some(key => !Object.hasOwn(answers, key))) {
      return praiseResponse({ error: "성함, 참석 여부와 입력 내용을 확인해 주세요." }, 400);
    }
    const form = await getPublishedForm(retreatId, formId);
    if (!form?.open) {
      return praiseResponse({ error: "현재 교사 참석 응답을 받고 있지 않습니다." }, 403);
    }
    if ("partialDate" in answers && answers.partialDate) {
      const available = teacherPartialDates(form.details.dates);
      if (available.length && !available.includes(answers.partialDate)) {
        return praiseResponse({ error: "신청서를 새로 열어 부분 참석 날짜를 다시 선택해 주세요." }, 400);
      }
    }
    const path = `${teacherAttendanceResponsesPath(retreatId, formId)}/${id}`;
    const database = getPraiseAdmin().database;
    const consented = answers.insuranceConsent === true;
    // 배포 전 저장된 응답의 재시도는 받되, 예시 동의만으로 새 보험 응답을 만들지 않는다.
    if (consented && insurance === undefined && sameResponse(await database.get(path), answers, null)) {
      return praiseResponse({ submitted: true });
    }
    const settings = consented ? insuranceSettings(retreatId, formId, form.insuranceRetainedUntil) : null;
    if (consented && !settings) {
      return praiseResponse({ error: "현재 여행자보험 번호를 제출할 수 없습니다. 참석확인서를 새로 열어 주세요." }, 403);
    }
    const sealed = settings ? validInsuranceForKey(insurance, settings) : null;
    if (consented ? !sealed : insurance !== undefined) {
      return praiseResponse({ error: "보험 동의와 암호화된 번호를 확인해 주세요. 참석확인서를 새로 열어 다시 시도해 주세요." }, 400);
    }
    let requiredError: string | undefined;
    if (answers.status === "부분참") {
      if (!hasTeacherPartialAttendance(answers)) requiredError = teacherPartialAttendanceRequired;
      else if (answers.travel === "자차 이용") {
        if (answers.carpoolAvailable === undefined) requiredError = teacherCarpoolChoiceRequired;
        else if (answers.carpoolAvailable && answers.carpoolSeats === undefined) requiredError = teacherCarpoolSeatsRequired;
      }
    }
    if (requiredError) {
      // 필수 항목이 생기기 전에 저장된 동일한 응답은 재시도할 수 있다.
      if (sameResponse(await database.get(path), answers, sealed)) return praiseResponse({ submitted: true });
      return praiseResponse({ error: requiredError }, 400);
    }
    const submittedAt = Date.now();
    const result = await database.transaction(path, current => current === null
      ? { ...answers, submittedAt, ...(sealed ? { encryptedInsurance: { ...sealed, consentedAt: submittedAt } } : {}) }
      : undefined);
    if (result.committed) return praiseResponse({ submitted: true }, 201);
    if (sameResponse(result.value, answers, sealed)) return praiseResponse({ submitted: true });
    return praiseResponse({ error: "이미 제출된 응답입니다. 변경은 수련회 행정팀에 문의해 주세요." }, 409);
  } catch (error) {
    if (error instanceof PraiseDomainError) return praiseResponse({ error: error.message }, error.status);
    return praiseResponse({ error: "참석 응답을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 503);
  }
}
