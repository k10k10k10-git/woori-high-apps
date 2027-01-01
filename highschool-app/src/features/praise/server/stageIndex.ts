import "server-only";
import { unstable_cache } from "next/cache";
import type { PraiseStageVersion } from "../types";
import { fingerprint } from "./stageModel";

/** 등단 기록의 목차. 이름·배정은 담지 않는다. */
export type PraiseStageIndexEntry = Pick<PraiseStageVersion, "id" | "meetingId" | "kind" | "worshipDate" | "createdAt">;

// 등단 기록은 저장한 뒤 고치지 않고 새 번호로만 쌓인다. 그래서 번호 목록이 같으면 목차도 같다.
function cached(workspaceId: string, ids: readonly string[], load: () => PraiseStageIndexEntry[]) {
  return unstable_cache(async () => load(), ["praise-stage-index", workspaceId, fingerprint([...ids].sort())])();
}
const NOT_REMEMBERED = new Error("stage_index_not_remembered");

/** 이 번호 목록으로 적어 둔 목차. 없거나 캐시를 쓸 수 없으면 null이고, 부르는 쪽은 등단표를 나중에 채운다. */
export async function recallStageIndex(workspaceId: string, ids: readonly string[]): Promise<PraiseStageIndexEntry[] | null> {
  if (ids.length === 0) return [];
  // 실패한 계산은 캐시에 남지 않으므로 '있는지 보기'로 쓸 수 있다.
  return cached(workspaceId, ids, () => { throw NOT_REMEMBERED; }).catch(() => null);
}

let remembered = "";
/** 원장 전체를 읽은 김에 목차를 적어 둔다. 실패해도 조회 결과에는 영향이 없다. */
export async function rememberStageIndex(workspaceId: string, versions: PraiseStageVersion[]): Promise<void> {
  const ids = versions.map((version) => version.id);
  const key = `${workspaceId}:${fingerprint([...ids].sort())}`;
  if (ids.length === 0 || remembered === key) return;
  try {
    await cached(workspaceId, ids, () => versions.map(({ id, meetingId, kind, worshipDate, createdAt }) => ({ id, meetingId, kind, worshipDate, createdAt })));
    remembered = key;
  } catch { /* 다음 조회에서 다시 적는다. */ }
}
