import WorkspaceSkeleton from "@/components/WorkspaceSkeleton";

/** ProgramPreparationClient가 자료와 잠금을 확인하는 동안 보이는 모습과 같다. */
export default function Loading() {
  return (
    <div className="min-h-screen px-4 py-8" style={{ background: "var(--color-bg)" }}>
      <div className="program-preparation-main"><WorkspaceSkeleton label="프로그램 준비 화면을 불러오는 중입니다." rows={7} variant="page" /></div>
    </div>
  );
}
