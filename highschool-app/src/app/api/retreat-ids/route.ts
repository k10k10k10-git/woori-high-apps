import { canRequestReadRetreats } from "@/features/praise/server/httpAuth";
import { listRetreatIds } from "@/features/praise/server/references";
import { praiseHttp } from "@/features/praise/server/http";
import { requireValue } from "@/features/praise/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 수련회 ID만 돌려준다. 이름·기간은 화면이 기존 규칙으로 직접 구독한다. */
export function GET(request: Request) {
  return praiseHttp(async () => {
    requireValue(await canRequestReadRetreats(request), "승인된 사역 계정으로 이용해 주세요.", "forbidden", 403);
    return { ids: await listRetreatIds() };
  });
}
