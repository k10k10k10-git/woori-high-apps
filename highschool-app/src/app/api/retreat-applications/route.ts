import { applicationDraft, isApplicationDraft, normalizeApplication, receiptCode, validateApplication } from "@/features/retreatApplication/application";
import { getPublishedForm } from "@/features/retreatApplication/settings";
import { insuranceSettings, validInsuranceForKey } from "@/features/retreatApplication/insuranceSettings";
import type { SavedInsurance } from "@/features/retreatApplication/insuranceCrypto";
import { formResponsesPath, isApplicationId, isRetreatId } from "@/features/retreatApplication/forms";
import { praiseJson, praiseResponse } from "@/features/praise/server/http";
import { getPraiseAdmin } from "@/features/praise/server/supabaseAdmin";
import { PraiseDomainError } from "@/features/praise/server/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await praiseJson(request, 8192) as {
      id?: unknown; retreatId?: unknown; formId?: unknown; answers?: unknown; insurance?: unknown;
    } | null;
    const { id, retreatId, formId, answers: draft, insurance } = body ?? {};
    if (!isApplicationId(id) || !isRetreatId(retreatId) || !isApplicationId(formId) || !isApplicationDraft(draft)
      || Object.keys(body ?? {}).some(key => !["id", "retreatId", "formId", "answers", "insurance"].includes(key))) {
      return praiseResponse({ error: "신청서 입력 내용을 확인해 주세요." }, 400);
    }
    const answers = normalizeApplication(draft);
    const errors = validateApplication(answers);
    if (Object.keys(errors).length) return praiseResponse({ error: "신청서 입력 내용을 확인해 주세요.", errors }, 400);

    const form = await getPublishedForm(retreatId, formId);
    if (!form?.open) return praiseResponse({ error: "현재 신청을 받고 있지 않습니다." }, 403);

    const settings = insuranceSettings(retreatId, formId, form.insuranceRetainedUntil);
    if (answers.insurance === "yes" && form.insuranceRetainedUntil !== undefined && !settings) {
      return praiseResponse({ error: "현재 여행자보험 번호 제출을 받을 수 없습니다. 신청서를 새로 열어 주세요." }, 403);
    }
    const sealed = settings && answers.insurance === "yes" ? validInsuranceForKey(insurance, settings) : null;
    if (settings && answers.insurance === "yes" ? !sealed : insurance !== undefined) {
      return praiseResponse({ error: "보험 동의와 암호화된 번호를 확인해 주세요. 신청서를 새로 열어 다시 시도할 수 있습니다." }, 400);
    }
    const submittedAt = Date.now();
    const database = getPraiseAdmin().database;
    const result = await database.transaction(`${formResponsesPath(retreatId, formId)}/${id}`, (current) =>
      current === null ? { ...answers, submittedAt, ...(sealed ? { encryptedInsurance: { ...sealed, consentedAt: submittedAt } } : {}) } : undefined);
    if (!result.committed) {
      const previous = result.value as (Partial<typeof answers> & { encryptedInsurance?: SavedInsurance }) | null;
      if (!previous || previous.encryptedInsurance?.keyId !== sealed?.keyId
        || previous.encryptedInsurance?.ciphertext !== sealed?.ciphertext || Object.keys(applicationDraft).some((key) => {
        const field = key as keyof typeof answers;
        return previous[field] !== answers[field];
      })) {
        return praiseResponse({ error: "신청서가 이미 제출되었습니다. 수정은 담임 선생님께 문의해 주세요." }, 409);
      }
    }
    // 배포 전에 열어 둔 신청서 탭도 같은 제출 확인 응답을 받는다.
    return praiseResponse({ receipt: receiptCode(id) }, result.committed ? 201 : 200);
  } catch (error) {
    if (error instanceof PraiseDomainError) return praiseResponse({ error: error.message }, error.status);
    return praiseResponse({ error: "신청을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 503);
  }
}
