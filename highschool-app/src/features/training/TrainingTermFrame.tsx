"use client";

import Link from "next/link";
import WorkspaceSkeleton from "@/components/WorkspaceSkeleton";
import { useAuth } from "@/context/AuthContext";
import { canAccessArea, canEditArea } from "@/features/portal/accessPolicy";
import { canAccessOperationsCenter } from "@/features/teams/teamModel";
import TrainingAccessState from "./TrainingAccessState";

export type TrainingTermSection = "overview" | "roster" | "attendance" | "curriculum";
const SECTIONS: Array<{ key: TrainingTermSection; label: string }> = [
  { key: "overview", label: "개요" }, { key: "roster", label: "명단" },
  { key: "attendance", label: "출석" }, { key: "curriculum", label: "커리큘럼" },
];

/** 제목·구역 단추 틀. 경로의 loading.tsx와 실제 화면이 함께 써서 넘어갈 때 틀이 바뀌지 않는다. */
export function TrainingTermFrame({ semesterId, section, title, children }: { semesterId: string; section?: string; title?: string; children: React.ReactNode }) {
  const { roles, teamMemberships } = useAuth();
  const editable = canAccessOperationsCenter(roles, teamMemberships) && canEditArea("semester", roles);
  return <TrainingAccessState allowed={canAccessArea("semester", roles)}><main className="team-term-page">
    <header className="team-term-header"><div className="team-workspace-title"><Link href="/training">훈련</Link><span>/</span><span>{semesterId}</span></div><div className="team-term-heading"><div><h1>훈련 · {title ?? semesterId}</h1></div>{!editable && <span className="team-role-badge">조회 전용</span>}</div><nav className="team-term-tabs" aria-label={`${semesterId} 훈련 메뉴`}>{SECTIONS.map((item) => <Link key={item.key} href={`/training/terms/${encodeURIComponent(semesterId)}/${item.key}`} aria-current={section === item.key ? "page" : undefined}>{item.label}</Link>)}</nav></header>
    <section className="team-term-content">{children}</section>
  </main></TrainingAccessState>;
}

export function TrainingTermSkeleton() {
  return <WorkspaceSkeleton label="훈련 학기 정보를 불러오는 중입니다." rows={7} variant="page" />;
}
