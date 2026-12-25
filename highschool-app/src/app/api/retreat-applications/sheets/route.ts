import { timingSafeEqual } from "node:crypto";
import { applicationDraft, isApplicationDraft, receiptCode } from "@/features/retreatApplication/application";
import {
  formResponsesPath, isApplicationId, isRetreatId, readFormDetails, retreatFormPath, retreatFormsPath,
} from "@/features/retreatApplication/forms";
import { praiseJson, praiseResponse } from "@/features/praise/server/http";
import { getPraiseAdmin } from "@/features/praise/server/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headings = ["접수번호", "제출 시각 (KST)", "학생 이름", "성별", "부서", "학년", "반", "학생 연락처",
  "보호자 연락처", "여행자보험", "기타 사항", "정보 수집 동의"];
const timeFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "medium" });

function authorized(request: Request) {
  const token = process.env.RETREAT_SHEETS_SYNC_TOKEN?.trim();
  if (!token || token.length < 32) return false;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function entries(value: unknown): [string, unknown][] {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value) : [];
}

function sheetRow(id: string, value: unknown) {
  if (!isApplicationId(id) || !value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const submission = Object.fromEntries(Object.keys(applicationDraft).map(key => [key, record[key]]));
  if (!isApplicationDraft(submission) || typeof record.submittedAt !== "number"
    || !Number.isFinite(new Date(record.submittedAt).getTime())) return [];
  return [[receiptCode(id), timeFormat.format(record.submittedAt), submission.name, submission.gender, submission.part,
    submission.grade, submission.classNo, submission.studentPhone, submission.guardianPhone,
    submission.insurance === "yes" ? "신청" : "미신청", submission.notes, submission.consent ? "동의" : "미동의"]];
}

export async function GET(request: Request) {
  if (!authorized(request)) return praiseResponse({ error: "동기화 권한이 필요합니다." }, 401);
  try {
    const db = getPraiseAdmin().database;
    const retreats = entries(await db.shallow("retreatsPrivate")).map(([id]) => id).filter(isRetreatId);
    const forms = (await Promise.all(retreats.map(async (retreatId) => {
      const saved = entries(await db.get(retreatFormsPath(retreatId)));
      return Promise.all(saved.flatMap(([formId, value]) => {
        const details = readFormDetails(value);
        if (!isApplicationId(formId) || !details) return [];
        return [(async () => {
          const responses = entries(await db.get(formResponsesPath(retreatId, formId)));
          const rows = responses.flatMap(([id, response]) => sheetRow(id, response));
          rows.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
          const storedId = (value as {sheetId?: unknown}).sheetId;
          return { retreatId, formId, title: details.title, rows, sheetId: typeof storedId === "string" ? storedId : null };
        })()];
      }));
    }))).flat();
    return praiseResponse({ headings, forms });
  } catch {
    return praiseResponse({ error: "수련회 응답을 불러오지 못했습니다." }, 503);
  }
}

export async function POST(request: Request) {
  if (!authorized(request)) return praiseResponse({ error: "동기화 권한이 필요합니다." }, 401);
  try {
    const requestBody = await praiseJson(request, 2048) as { retreatId?: unknown; formId?: unknown; sheetId?: unknown } | null;
    const { retreatId, formId, sheetId } = requestBody ?? {};
    if (!isRetreatId(retreatId) || !isApplicationId(formId) || typeof sheetId !== "string"
      || !/^[a-zA-Z0-9_-]{10,100}$/.test(sheetId)) return praiseResponse({ error: "시트 정보가 올바르지 않습니다." }, 400);
    const result = await getPraiseAdmin().database.transaction(retreatFormPath(retreatId, formId), current => {
      if (!readFormDetails(current)) return undefined;
      return { ...(current as Record<string, unknown>), sheetId };
    });
    return result.committed ? praiseResponse({ ok: true }) : praiseResponse({ error: "신청서를 찾을 수 없습니다." }, 404);
  } catch {
    return praiseResponse({ error: "응답 시트를 연결하지 못했습니다." }, 503);
  }
}
