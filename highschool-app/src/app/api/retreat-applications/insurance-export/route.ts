import { randomUUID } from "node:crypto";
import { canSeeSensitiveRetreat } from "@/features/portal/accessPolicy";
import { praiseJson, praiseResponse } from "@/features/praise/server/http";
import { authenticatePraiseRequest } from "@/features/praise/server/httpAuth";
import { getPraiseAdmin, PraiseRequestError } from "@/features/praise/server/supabaseAdmin";
import { PraiseDomainError } from "@/features/praise/server/validation";
import { formResponsesPath, isApplicationId, isRetreatId, readPublishedFormDetails, retreatFormPath } from "@/features/retreatApplication/forms";
import { insuranceSettings, validInsuranceForKey } from "@/features/retreatApplication/insuranceSettings";
import type { InsuranceRow } from "@/features/retreatApplication/insuranceCrypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function exportError(error: unknown) {
  if (error instanceof PraiseDomainError) return praiseResponse({ error: error.message }, error.status);
  if (error instanceof PraiseRequestError && error.status === 401) return praiseResponse({ error: "다시 로그인해 주세요." }, 401);
  return praiseResponse({ error: "보험 제출 자료를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 503);
}

async function insuranceAccess(request: Request, retreatId: string, formId: string) {
  const settings = insuranceSettings(retreatId, formId);
  if (!settings) return null;
  const actor = await authenticatePraiseRequest(request);
  return actor.uid === settings.exporterUid && canSeeSensitiveRetreat(actor.roles) ? { settings, actor } : null;
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const retreatId = params.get("retreatId");
    const formId = params.get("formId");
    if (!isRetreatId(retreatId) || !isApplicationId(formId)) return praiseResponse({ allowed: false });
    return praiseResponse({ allowed: !!await insuranceAccess(request, retreatId, formId) });
  } catch (error) {
    return exportError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await praiseJson(request, 1024) as { retreatId?: unknown; formId?: unknown } | null;
    const { retreatId, formId } = body ?? {};
    if (!isRetreatId(retreatId) || !isApplicationId(formId)) return praiseResponse({ error: "보험 신청서를 확인해 주세요." }, 400);
    const access = await insuranceAccess(request, retreatId, formId);
    if (!access) return praiseResponse({ error: "지정된 보험 담당자만 제출 자료를 받을 수 있습니다." }, 403);
    const { settings, actor } = access;
    const db = getPraiseAdmin().database;
    const raw = await db.get(formResponsesPath(retreatId, formId));
    const rows: InsuranceRow[] = [];
    for (const [id, value] of Object.entries((raw ?? {}) as Record<string, unknown>)) {
      const row = value as { name?: unknown; insurance?: unknown; consent?: unknown; encryptedInsurance?: { consentedAt?: unknown } } | null;
      if (!row?.encryptedInsurance || row.insurance !== "yes" || row.consent !== true) continue;
      const encrypted = validInsuranceForKey(row.encryptedInsurance, settings);
      if (!encrypted || !isApplicationId(id) || typeof row.name !== "string" || !row.name.trim() || row.name.length > 40
        || typeof row.encryptedInsurance.consentedAt !== "number" || !Number.isFinite(row.encryptedInsurance.consentedAt)) {
        return praiseResponse({ error: "일부 보험 응답의 암호문 또는 동의 기록을 확인할 수 없습니다." }, 409);
      }
      rows.push({ id, name: row.name, encrypted });
    }
    if (!rows.length) return praiseResponse({ error: "동의한 암호화 보험 응답이 없습니다." }, 404);
    if (!insuranceSettings(retreatId, formId)) return praiseResponse({ error: "보험 자료의 보관 기간이 지났습니다." }, 403);

    const exportId = randomUUID();
    const requestedAt = Date.now();
    // 접수용 본문이 삭제된 경우 새 노드를 만들지 않는다.
    const audit = await db.transaction(retreatFormPath(retreatId, formId), current => {
      if (!readPublishedFormDetails(current)) return undefined;
      const form = current as { insuranceExports?: Record<string, unknown> };
      return { ...form, insuranceExports: { ...form.insuranceExports, [exportId]: { actorUid: actor.uid, requestedAt, count: rows.length } } };
    });
    if (!audit.committed) return praiseResponse({ error: "보험 자료 요청 기록을 남기지 못했습니다." }, 409);
    return praiseResponse({ rows });
  } catch (error) {
    return exportError(error);
  }
}
