import { applicationDraft, isApplicationDraft, normalizeApplication, receiptCode, validateApplication, type ApplicationDraft } from "@/features/retreatApplication/application";
import { getApplicationClassChoices, getPublishedForm } from "@/features/retreatApplication/settings";
import { insuranceSettings, validInsuranceForKey } from "@/features/retreatApplication/insuranceSettings";
import type { InsuranceCiphertext, SavedInsurance } from "@/features/retreatApplication/insuranceCrypto";
import { formResponsesPath, isApplicationId, isRetreatId } from "@/features/retreatApplication/forms";
import { praiseJson, praiseResponse } from "@/features/praise/server/http";
import { getPraiseAdmin } from "@/features/praise/server/supabaseAdmin";
import { PraiseDomainError } from "@/features/praise/server/validation";

export const runtime = "nodejs";

function sameResponse(value: unknown, answers: ApplicationDraft, sealed: InsuranceCiphertext | null) {
  const previous = value as (Partial<ApplicationDraft> & { encryptedInsurance?: SavedInsurance }) | null;
  return !!previous && previous.encryptedInsurance?.keyId === sealed?.keyId
    && previous.encryptedInsurance?.ciphertext === sealed?.ciphertext
    && Object.keys(applicationDraft).every(key => {
      const field = key as keyof ApplicationDraft;
      return previous[field] === answers[field];
    });
}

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

    const database = getPraiseAdmin().database;
    const path = `${formResponsesPath(retreatId, formId)}/${id}`;
    const insured = answers.insurance === "yes";
    // 기존 보험 응답의 재시도는 이미 저장된 응답과 일치할 때만 성공으로 반환한다.
    if (insured && insurance === undefined && sameResponse(await database.get(path), answers, null)) {
      return praiseResponse({ receipt: receiptCode(id) });
    }

    const settings = insured ? insuranceSettings(retreatId, formId, form.insuranceRetainedUntil) : null;
    if (insured && !settings) {
      return praiseResponse({ error: "현재 여행자보험 번호 제출을 받을 수 없습니다. 신청서를 새로 열어 주세요." }, 403);
    }
    const sealed = settings && insured ? validInsuranceForKey(insurance, settings) : null;
    if (insured ? !sealed : insurance !== undefined) {
      return praiseResponse({ error: "보험 동의와 암호화된 번호를 확인해 주세요. 신청서를 새로 열어 다시 시도할 수 있습니다." }, 400);
    }
    const choices = await getApplicationClassChoices(retreatId, form.details.dates);
    const group = choices[`${answers.part}-${answers.grade}`];
    const invalidClass = group && !Object.hasOwn(group, answers.classNo);
    const submittedAt = Date.now();
    const result = await database.transaction(path, (current) =>
      current === null && !invalidClass
        ? { ...answers, submittedAt, ...(sealed ? { encryptedInsurance: { ...sealed, consentedAt: submittedAt } } : {}) }
        : undefined);
    if (!result.committed && !sameResponse(result.value, answers, sealed)) {
      if (invalidClass) {
        return praiseResponse({
          error: "신청서를 새로 열어 최신 반 목록에서 선택해 주세요.",
          errors: { classNo: "해당 부서와 학년에 등록된 반을 선택해 주세요." },
        }, 400);
      }
      return praiseResponse({ error: "신청서가 이미 제출되었습니다. 수정은 담임 선생님께 문의해 주세요." }, 409);
    }
    // 배포 전에 열어 둔 신청서 탭도 같은 제출 확인 응답을 받는다.
    return praiseResponse({ receipt: receiptCode(id) }, result.committed ? 201 : 200);
  } catch (error) {
    if (error instanceof PraiseDomainError) return praiseResponse({ error: error.message }, error.status);
    return praiseResponse({ error: "신청을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 503);
  }
}
