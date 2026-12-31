import { praiseJson, praiseResponse } from "@/features/praise/server/http";
import { getPraiseAdmin } from "@/features/praise/server/supabaseAdmin";
import { PraiseDomainError } from "@/features/praise/server/validation";
import { isApplicationId, isRetreatId, teacherAttendanceResponsesPath } from "@/features/retreatApplication/forms";
import { getPublishedForm } from "@/features/retreatApplication/settings";
import { readTeacherAttendanceAnswers, teacherPartialDates } from "@/features/retreatApplication/teacherAttendance";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const payload = await praiseJson(request, 2048) as {
      id?: unknown; retreatId?: unknown; formId?: unknown; answers?: unknown;
    } | null;
    const { id, retreatId, formId, answers: draft } = payload ?? {};
    const answers = readTeacherAttendanceAnswers(draft);
    if (!isApplicationId(id) || !isRetreatId(retreatId) || !isApplicationId(formId) || !answers
      || Object.keys(payload ?? {}).some(key => !["id", "retreatId", "formId", "answers"].includes(key))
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
    const submittedAt = Date.now();
    const result = await getPraiseAdmin().database.transaction(path, current =>
      current === null ? { ...answers, submittedAt } : undefined);
    if (result.committed) return praiseResponse({ submitted: true }, 201);

    const previous = readTeacherAttendanceAnswers(result.value);
    if (previous && JSON.stringify(previous) === JSON.stringify(answers)) return praiseResponse({ submitted: true });
    return praiseResponse({ error: "이미 제출된 응답입니다. 변경은 수련회 행정팀에 문의해 주세요." }, 409);
  } catch (error) {
    if (error instanceof PraiseDomainError) return praiseResponse({ error: error.message }, error.status);
    return praiseResponse({ error: "참석 응답을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 503);
  }
}
