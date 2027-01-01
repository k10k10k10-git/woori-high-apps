"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import WorkspaceSkeleton from "@/components/WorkspaceSkeleton";
import { useAuth } from "@/context/AuthContext";
import { sundayTeamOf, type SundayTeamKey } from "@/features/portal/featureCatalog";
import { praiseReturnHref } from "@/features/praise/navigation";
import { TeamAccessState } from "./TeamAccessState";
import { canAccessTeam, canBrowseTeam } from "./teamModel";

export type TeamTermSection = "overview" | "roster" | "attendance" | "curriculum" | "records";

const SECTIONS: Array<{ key: TeamTermSection; label: string }> = [
  { key: "overview", label: "개요" },
  { key: "roster", label: "명단" },
  { key: "attendance", label: "출석" },
  { key: "curriculum", label: "커리큘럼" },
  { key: "records", label: "자료·기록" },
];

export function useTeamTermLinks(teamKey: SundayTeamKey, semesterId: string) {
  const { roles, teamMemberships } = useAuth();
  const query = useSearchParams();
  const praiseBack = teamKey === "praise" ? praiseReturnHref(new URLSearchParams(query.toString())) : null;
  const attendanceQuery = praiseBack ? new URLSearchParams(praiseBack.split("?")[1]) : new URLSearchParams();
  attendanceQuery.set("semester", semesterId);
  attendanceQuery.set("tab", "attendance");
  return {
    weeklyAllowed: canAccessTeam(teamKey, roles, teamMemberships, semesterId),
    weeklyHref: `/teams/${teamKey}/ongoing?semester=${encodeURIComponent(semesterId)}`,
    praiseBack,
    praiseAttendanceHref: `/teams/praise/ongoing?${attendanceQuery}`,
  };
}

/** 제목·구역 단추 틀. 경로의 loading.tsx와 실제 화면이 함께 써서 넘어갈 때 틀이 바뀌지 않는다. */
export function TeamTermFrame({ teamKey, semesterId, section, title, past = false, children }: { teamKey: SundayTeamKey; semesterId: string; section?: string; title?: string; past?: boolean; children: React.ReactNode }) {
  const { roles, teamMemberships } = useAuth();
  const { weeklyAllowed, weeklyHref, praiseBack, praiseAttendanceHref } = useTeamTermLinks(teamKey, semesterId);
  const teamMeta = sundayTeamOf(teamKey)!;
  return <TeamAccessState allowed={canBrowseTeam(teamKey, roles, teamMemberships, semesterId)}><main className="team-term-page">
    <header className="team-term-header">
      <div className="team-workspace-title"><Link href="/teams">팀</Link><span>/</span><Link href={`/teams/${teamKey}`}>{teamMeta.label}</Link><span>/</span><span>{semesterId}</span></div>
      <div className="team-term-heading"><div><h1>{teamMeta.label} · {title ?? semesterId}</h1></div>{past && <span className="team-role-badge">지난 학기</span>}</div>
      {weeklyAllowed && <div className="mb-3"><Link className="btn-secondary" href={praiseBack ?? weeklyHref}>{praiseBack ? "같은 모임 업무로 돌아가기" : "주간·주일 업무 열기"}</Link></div>}
      <nav className="team-term-tabs" aria-label={`${teamMeta.label} ${semesterId} 메뉴`}>{SECTIONS.map((item) => <Link key={item.key} href={item.key === "attendance" && teamKey === "praise" && weeklyAllowed ? praiseAttendanceHref : `/teams/${teamKey}/terms/${encodeURIComponent(semesterId)}/${item.key}`} aria-current={section === item.key ? "page" : undefined}>{item.label}</Link>)}</nav>
    </header>
    <section className="team-term-content">{children}</section>
  </main></TeamAccessState>;
}

export function TeamTermSkeleton() {
  return <WorkspaceSkeleton label="팀 학기 정보를 불러오는 중입니다." rows={7} variant="page" />;
}
