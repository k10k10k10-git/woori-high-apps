import { notFound } from "next/navigation";
import { SUNDAY_MINISTRY_TEAMS, sundayTeamOf } from "@/features/portal/featureCatalog";
import TeamWorkspace from "@/features/teams/TeamWorkspace";

// 정해진 팀만 빌드 때 만들어 메뉴에서 미리 받게 한다. 목록 밖 주소는 404다.
// 정적 결과에는 팀 키만 들어가고, 로그인·권한 판정과 자료 읽기는 TeamWorkspace가 브라우저에서 한다.
export const dynamicParams = false;

export function generateStaticParams() {
  return SUNDAY_MINISTRY_TEAMS.map(({ key }) => ({ team: key }));
}

export default async function Page({ params }: { params: Promise<{ team: string }> }) {
  const { team } = await params;
  const meta = sundayTeamOf(team);
  if (!meta) notFound();
  return <TeamWorkspace teamKey={meta.key} />;
}
