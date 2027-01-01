import { authenticateWithPending } from "@/features/praise/server/httpAuth";
import { listSemesterIds } from "@/features/praise/server/references";
import { praiseHttp } from "@/features/praise/server/http";
import { requireValue } from "@/features/praise/server/validation";
import { hasAnyMinistryRole } from "@/features/portal/accessPolicy";
import { canViewSemesterOperations } from "@/features/teams/teamModel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return praiseHttp(async () => {
    // 확인된 계정일 때만 역할과 ID를 함께 읽는다. ID는 아래 권한 판정을 통과해야 응답에 담고, 아니면 버린다.
    const { actor, pending: pendingIds } = await authenticateWithPending(request, listSemesterIds);
    const hasMinistryRole = hasAnyMinistryRole(actor.roles);
    requireValue(hasMinistryRole || canViewSemesterOperations(actor.roles, actor.teamMemberships), "승인된 사역 계정으로 이용해 주세요.", "forbidden", 403);
    const ids = await pendingIds;
    return { ids: hasMinistryRole ? ids : ids.filter((semesterId) => canViewSemesterOperations(actor.roles, actor.teamMemberships, semesterId)) };
  });
}
