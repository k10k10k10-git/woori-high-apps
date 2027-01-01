"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import { useParams, useSearchParams } from "next/navigation";
import WorkspaceAccessGate from "@/components/WorkspaceAccessGate";
import WorkspaceSkeleton from "@/components/WorkspaceSkeleton";
import { useAuth } from "@/context/AuthContext";
import { canManageAnnualFinance } from "@/features/portal/accessPolicy";
import { SUNDAY_MINISTRY_TEAMS, sundayTeamOf } from "@/features/portal/featureCatalog";
import { canEditTeam } from "@/features/teams/teamModel";

/**
 * SundayMinistryClient의 머리글·탭과 같은 틀(loading.render.test.tsx가 대조한다).
 * 그 파일을 import하면 로딩 화면이 본문 코드 전체를 기다리므로 틀만 따로 둔다.
 * 접근 거절은 page가 판정한다 — 여기서는 로그인·역할 확인 상태까지만 같은 안내를 보인다.
 */
export default function Loading() {
  const { team } = useParams<{ team: string }>();
  const query = useSearchParams();
  const { roles, teamMemberships } = useAuth();
  const meta = sundayTeamOf(team);
  if (!meta) return <WorkspaceSkeleton label="팀 업무를 불러오는 중입니다." rows={7} variant="page" />;
  const praise = meta.key === "praise";
  const tabs: readonly string[] = praise ? [] : meta.tabs;
  const selected = tabs.find((name) => name === query.get("tab")) ?? tabs[0];
  const readOnly = !praise && !(selected === "연간 회계" && canManageAnnualFinance(roles)) && !canEditTeam(meta.key, roles, teamMemberships);
  return <WorkspaceAccessGate allowed area={`${meta.label} 주간·주일 업무`} backHref="/teams" backLabel="팀 목록으로"><div className="semester-scope">
    <header className="workspace-sticky-header" inert>
      <div className="workspace-header"><div className="workspace-wrap"><div className="flex min-w-0 flex-wrap items-center gap-2 py-3 sm:gap-3">
        <span className="shrink-0 rounded-lg px-2 py-1.5 text-[length:var(--role-meta)] text-slate-400"><ArrowLeft aria-hidden="true" className="inline align-[-2px]" size={13} /> 팀</span>
        <span className="rounded-full px-2 py-0.5 text-[length:var(--role-meta)] font-semibold sm:text-xs" style={{ background: "var(--color-badge-bg)", color: "var(--color-badge-text)", border: "1px solid var(--color-badge-border)" }}>{meta.key === "admin" ? "행정 업무" : "주간·주일 업무"}</span>
        <h1 className="min-w-0 flex-[1_0_6rem] truncate text-sm font-bold text-white sm:text-base">{meta.label}</h1>
        <label className="flex min-w-0 items-center gap-2 text-xs text-slate-500"><span className="shrink-0">팀 변경</span><select aria-label="현재 팀·팀 변경" className="input max-w-36" defaultValue={meta.key}>
          {SUNDAY_MINISTRY_TEAMS.map((item) => <option key={item.key} value={item.key}>{item.label}{item.status === "planned" ? " · 기획 중" : ""}</option>)}
        </select></label>
        {readOnly && <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[length:var(--role-meta)] font-semibold text-slate-300 sm:text-xs">조회 전용</span>}
      </div></div></div>
      {tabs.length > 0 && <div className="workspace-tabs"><div className="workspace-wrap workspace-wrap--tabs"><div className="tab-scroll-container flex gap-0 overflow-x-auto scrollbar-hide" role="tablist" aria-label={`팀·주일 운영 ${meta.label} 탭`}>
        {tabs.map((name) => <button key={name} type="button" role="tab" aria-selected={selected === name} className="workspace-tab">{name}</button>)}
      </div></div></div>}
    </header>
    {praise
      ? <p role="status" className="p-8">찬양팀 화면을 불러오고 있습니다…</p>
      : <main className="workspace-wrap workspace-main"><WorkspaceSkeleton label={`${meta.label} 업무를 불러오는 중입니다.`} rows={7} variant="page" /></main>}
  </div></WorkspaceAccessGate>;
}
