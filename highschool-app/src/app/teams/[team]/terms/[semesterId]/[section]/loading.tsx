"use client";

import { useParams } from "next/navigation";
import { sundayTeamOf } from "@/features/portal/featureCatalog";
import { TeamTermFrame, TeamTermSkeleton } from "@/features/teams/TeamTermFrame";

export default function Loading() {
  const { team, semesterId, section } = useParams<{ team: string; semesterId: string; section: string }>();
  const meta = sundayTeamOf(team);
  // 없는 팀 주소는 page가 notFound로 처리한다.
  if (!meta) return <TeamTermSkeleton />;
  return <TeamTermFrame teamKey={meta.key} semesterId={decodeURIComponent(semesterId)} section={section}><TeamTermSkeleton /></TeamTermFrame>;
}
