import WorkspaceSkeleton from "@/components/WorkspaceSkeleton";

/** RetreatPageClient가 수련회 정보를 기다리는 동안 보이는 모습과 같다 — 이어질 때 화면이 바뀌지 않는다. */
export default function Loading() {
  return <div className="team-first-page"><WorkspaceSkeleton label="수련회 행정 화면을 불러오는 중입니다." rows={7} variant="page" /></div>;
}
