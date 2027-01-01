import { canAccountReadRetreats, verifyPraiseRequest } from "@/features/praise/server/httpAuth";
import { listRetreatIds } from "@/features/praise/server/references";
import { praiseHttp } from "@/features/praise/server/http";
import { requireValue } from "@/features/praise/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 수련회 ID만 돌려준다. 이름·기간은 화면이 기존 규칙으로 직접 구독한다. */
export function GET(request: Request) {
  return praiseHttp(async () => {
    const account = await verifyPraiseRequest(request);
    // 확인된 계정일 때만 판정과 ID를 함께 읽는다. 판정을 통과하지 못하면 ID는 버린다(semester-ids 와 같은 방식).
    const pendingIds = listRetreatIds();
    pendingIds.catch(() => {});
    requireValue(await canAccountReadRetreats(account), "승인된 사역 계정으로 이용해 주세요.", "forbidden", 403);
    return { ids: await pendingIds };
  });
}
