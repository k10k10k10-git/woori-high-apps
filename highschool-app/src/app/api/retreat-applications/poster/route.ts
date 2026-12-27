import { createHash } from "node:crypto";
import { canEditArea } from "@/features/portal/accessPolicy";
import { praiseResponse } from "@/features/praise/server/http";
import { authenticatePraiseRequest } from "@/features/praise/server/httpAuth";
import { getPraiseAdmin, PraiseRequestError } from "@/features/praise/server/supabaseAdmin";
import { isApplicationId, isPosterId, isRetreatId, readPublishedApplication, retreatFormPath } from "@/features/retreatApplication/forms";
import { maxPosterBytes, posterTypes } from "@/features/retreatApplication/poster";
import { STORAGE_BUCKET } from "@/lib/storageUrl";

export const runtime = "nodejs";

function storagePath(retreatId: string, formId: string, posterId: string) {
  return `retreat-application-posters/${retreatId}/${formId}/${posterId}`;
}

function matchesImageHeader(type: string | null, bytes: Buffer) {
  if (type === "image/jpeg") return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  return type === "image/webp" && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

export async function POST(request: Request) {
  const params = new URL(request.url).searchParams;
  const retreatId = params.get("retreatId");
  const formId = params.get("formId");
  if (!isRetreatId(retreatId) || !isApplicationId(formId)) {
    return praiseResponse({ error: "수련회 신청서를 확인해 주세요." }, 400);
  }
  try {
    const actor = await authenticatePraiseRequest(request);
    if (!canEditArea("retreat-admin", actor.roles)) {
      return praiseResponse({ error: "수련회 행정 편집 권한이 필요합니다." }, 403);
    }
    const type = posterTypes.find(mime => mime === request.headers.get("content-type"));
    if (!type) return praiseResponse({ error: "JPG, PNG, WEBP 파일을 첨부해 주세요." }, 415);
    const tooLarge = () => praiseResponse({ error: "포스터는 4MB 이하로 첨부해 주세요." }, 413);
    if (Number(request.headers.get("content-length")) > maxPosterBytes) return tooLarge();
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length > maxPosterBytes) return tooLarge();
    if (!matchesImageHeader(type, bytes)) return praiseResponse({ error: "이미지 파일을 확인해 주세요." }, 415);

    const posterId = createHash("sha256").update(bytes).digest("hex");
    const { error } = await getPraiseAdmin().storage.from(STORAGE_BUCKET)
      .upload(storagePath(retreatId, formId, posterId), bytes, { upsert: true, contentType: type });
    if (error) return praiseResponse({ error: "포스터를 업로드하지 못했습니다." }, 503);
    return praiseResponse({ posterId }, 201);
  } catch (error) {
    if (error instanceof PraiseRequestError && error.status === 401) {
      return praiseResponse({ error: "다시 로그인한 뒤 첨부해 주세요." }, 401);
    }
    return praiseResponse({ error: "포스터를 업로드하지 못했습니다." }, 503);
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const retreatId = params.get("retreatId");
  const formId = params.get("formId");
  const posterId = params.get("posterId");
  const missing = () => praiseResponse({ error: "포스터를 찾을 수 없습니다." }, 404);
  if (!isRetreatId(retreatId) || !isApplicationId(formId) || !isPosterId(posterId)) return missing();
  try {
    const { database, storage } = getPraiseAdmin();
    const form = readPublishedApplication(await database.get(retreatFormPath(retreatId, formId)));
    if (form?.details.posterId !== posterId) return missing();
    const { data } = await storage.from(STORAGE_BUCKET).download(storagePath(retreatId, formId, posterId));
    const type = posterTypes.find(mime => mime === data?.type);
    if (!data || !type) return missing();
    return new Response(data, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return praiseResponse({ error: "포스터를 불러오지 못했습니다." }, 503);
  }
}
