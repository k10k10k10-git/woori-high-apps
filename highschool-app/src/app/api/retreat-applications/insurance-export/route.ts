import { randomUUID } from "node:crypto";
import { canViewRetreatInsuranceNumbers } from "@/features/portal/accessPolicy";
import { praiseJson, praiseResponse } from "@/features/praise/server/http";
import { authenticatePraiseRequest } from "@/features/praise/server/httpAuth";
import { getPraiseAdmin, PraiseRequestError } from "@/features/praise/server/supabaseAdmin";
import { PraiseDomainError } from "@/features/praise/server/validation";
import { formResponsesPath, isApplicationId, isRetreatId, readPublishedApplication, retreatFormPath, teacherAttendanceResponsesPath } from "@/features/retreatApplication/forms";
import { decryptStoredInsuranceNumber, insuranceSettings, validInsuranceForKey } from "@/features/retreatApplication/insuranceSettings";
import { getPublishedForm } from "@/features/retreatApplication/settings";
import type { InsuranceRow } from "@/features/retreatApplication/insuranceCrypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function exportError(error: unknown) {
  if (error instanceof PraiseDomainError) return praiseResponse({ error: error.message }, error.status);
  if (error instanceof PraiseRequestError && error.status === 401) return praiseResponse({ error: "다시 로그인해 주세요." }, 401);
  return praiseResponse({ error: "보험 자료를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 503);
}

async function insuranceAccess(request: Request, retreatId: string, formId: string) {
  const actor = await authenticatePraiseRequest(request);
  if (!canViewRetreatInsuranceNumbers(actor.roles)) return null;
  const form = await getPublishedForm(retreatId, formId);
  if (!form) return null;
  const settings = insuranceSettings(retreatId, formId, form.insuranceRetainedUntil);
  return settings ? { settings, actor, dates: form.details.dates } : null;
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
    const body = await praiseJson(request, 1024) as { retreatId?: unknown; formId?: unknown; id?: unknown; kind?: unknown } | null;
    const { retreatId, formId, id, kind } = body ?? {};
    if (!isRetreatId(retreatId) || !isApplicationId(formId) || (id !== undefined && !isApplicationId(id))
      || (kind !== undefined && (kind !== "teacher" || id === undefined))
      || Object.keys(body ?? {}).some(key => !["retreatId", "formId", "id", "kind"].includes(key))) {
      return praiseResponse({ error: "보험 신청서를 확인해 주세요." }, 400);
    }
    const access = await insuranceAccess(request, retreatId, formId);
    if (!access) return praiseResponse({ error: "수련회 행정팀만 보험 자료를 볼 수 있습니다." }, 403);
    const { settings, actor, dates } = access;
    const db = getPraiseAdmin().database;
    const path = retreatFormPath(retreatId, formId);
    const responsePath = kind === "teacher" ? teacherAttendanceResponsesPath(retreatId, formId) : formResponsesPath(retreatId, formId);
    const records: [string, unknown][] = id
      ? [[id, await db.get(`${responsePath}/${id}`)]]
      : Object.entries((await db.get(responsePath) ?? {}) as Record<string, unknown>);
    const rows: InsuranceRow[] = [];
    for (const [recordId, value] of records) {
      const row = value as {
        name?: unknown; insurance?: unknown; consent?: unknown; insuranceConsent?: unknown;
        encryptedInsurance?: { consentedAt?: unknown };
      } | null;
      const consented = kind === "teacher" ? row?.insuranceConsent === true : row?.insurance === "yes" && row.consent === true;
      if (!row?.encryptedInsurance || !consented) continue;
      const encrypted = validInsuranceForKey(row.encryptedInsurance, settings);
      if (!encrypted || !isApplicationId(recordId) || typeof row.name !== "string" || !row.name.trim() || row.name.length > 40
        || typeof row.encryptedInsurance.consentedAt !== "number" || !Number.isFinite(row.encryptedInsurance.consentedAt)) {
        return praiseResponse({ error: "일부 보험 응답의 암호문 또는 동의 기록을 확인할 수 없습니다." }, 409);
      }
      const number = decryptStoredInsuranceNumber(encrypted, settings, { retreatId, formId, id: recordId, kind });
      if (!number) return praiseResponse({ error: "보험 번호의 암호문을 확인할 수 없습니다." }, 409);
      rows.push({ id: recordId, name: row.name, number });
    }
    if (!rows.length) return praiseResponse({ error: "동의한 암호화 보험 응답이 없습니다." }, 404);
    const retainedUntil = Date.parse(settings.publicKey.retainedUntil);
    if (Date.now() >= retainedUntil) return praiseResponse({ error: "보험 자료의 보관 기간이 지났습니다." }, 403);

    const auditId = randomUUID();
    const requestedAt = Date.now();
    const auditField = id ? "insuranceViews" : "insuranceExports";
    const audit = await db.transaction(path, current => {
      const latest = readPublishedApplication(current);
      if (!latest || latest.details.dates !== dates || Date.now() >= retainedUntil) return undefined;
      const form = current as Partial<Record<"insuranceViews" | "insuranceExports", Record<string, unknown>>>;
      return {
        ...form,
        [auditField]: {
          ...form[auditField],
          [auditId]: { actorUid: actor.uid, requestedAt, ...(id ? { responseId: id, ...(kind ? { kind } : {}) } : { count: rows.length }) },
        },
      };
    });
    if (!audit.committed) return praiseResponse({ error: "보험 자료 요청 기록을 남기지 못했습니다." }, 409);
    if (Date.now() >= retainedUntil) return praiseResponse({ error: "보험 자료의 보관 기간이 지났습니다." }, 403);
    return praiseResponse(id ? { number: rows[0].number } : { rows });
  } catch (error) {
    return exportError(error);
  }
}
