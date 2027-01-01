"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import { useParams } from "next/navigation";
import WorkspaceAccessGate from "@/components/WorkspaceAccessGate";
import WorkspaceSkeleton from "@/components/WorkspaceSkeleton";
import { useAuth } from "@/context/AuthContext";
import { useViewMode } from "@/context/ViewModeContext";
import { canEditArea } from "@/features/portal/accessPolicy";
import { SEMESTER_TRAINING_TABS } from "@/features/portal/featureCatalog";
import { OPERATIONS_TAB_BY_SECTION } from "@/features/semester/operationsSections";
import { activeTeamKeys, canAccessOperationsCenter, canViewSemesterOperations } from "@/features/teams/teamModel";

const MOBILE_SECTIONS = [
  { label: "출석", tabs: ["출석"] },
  { label: "신청·배치", tabs: ["신청", "배치"] },
  { label: "커리큘럼", tabs: ["커리큘럼"] },
  { label: "운영", tabs: ["아카이브", "설정"] },
];

/**
 * SemesterClient의 머리글·탭·스켈레톤과 같은 틀(loading.render.test.tsx가 대조한다).
 * 그 파일을 import하면 로딩 화면이 본문 코드 전체를 기다리므로 틀만 따로 둔다.
 */
export default function Loading() {
  const params = useParams<{ semesterId: string; section: string }>();
  const semesterId = decodeURIComponent(params.semesterId);
  const { user, loading, roleError, roles, teamMemberships } = useAuth();
  const { isMobileView } = useViewMode();
  const allowed = canViewSemesterOperations(roles, teamMemberships, semesterId);
  const centralAccess = canAccessOperationsCenter(roles, teamMemberships);
  const canEdit = centralAccess && canEditArea("semester", roles);
  const activeTab = OPERATIONS_TAB_BY_SECTION[params.section] ?? "출석";
  if (user && !loading && !roleError && !allowed && activeTeamKeys(teamMemberships).length > 0) return <main className="team-first-state" role="status">담당 팀의 학기 화면으로 이동하고 있습니다…</main>;
  return <WorkspaceAccessGate allowed={allowed} area="학기 운영" backHref="/operations" backLabel="운영센터 메뉴로"><div className="semester-scope">
    <header className="workspace-sticky-header" inert>
      <div className="workspace-header"><div className="workspace-wrap"><div className="flex min-w-0 items-center gap-1.5 py-3 sm:gap-3">
        <span className="shrink-0 rounded-lg px-2 py-1.5 text-[length:var(--role-meta)] text-slate-400 sm:text-xs"><ArrowLeft aria-hidden="true" className="inline align-[-2px]" size={14} /> 목록</span>
        <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[length:var(--role-meta)] font-semibold sm:px-2 sm:text-xs" style={{ background: "var(--color-badge-bg)", color: "var(--color-badge-text)", border: "1px solid var(--color-badge-border)" }}>{semesterId}</span>
        <h1 className="min-w-0 flex-1 truncate text-xs font-bold text-white sm:text-base">학기 운영</h1>
        {!canEdit && <span className="shrink-0 rounded-full bg-amber-400/15 px-2 py-0.5 text-[length:var(--role-meta)] font-semibold text-amber-200 sm:text-xs">조회 전용</span>}
      </div></div></div>
      {centralAccess && <div className="workspace-tabs"><div className="workspace-wrap workspace-wrap--tabs">{isMobileView
        ? <div className="mobile-workspace-tabs" role="tablist" aria-label="학기 운영 주요 업무">{MOBILE_SECTIONS.map(({ label, tabs }) => <button key={label} type="button" role="tab" aria-selected={tabs.includes(activeTab)}>{label}</button>)}</div>
        : <div className="tab-scroll-container flex gap-0 overflow-x-auto scrollbar-hide" role="tablist" aria-label="훈련·사역팀 탭">{SEMESTER_TRAINING_TABS.map((name) => <button key={name} type="button" role="tab" aria-selected={activeTab === name} className="workspace-tab">{name === "신청" ? "신청 및 삭제" : name}{name === "설정" && !canEdit ? " · 권한 필요" : ""}</button>)}</div>}
      </div></div>}
    </header>
    <main className="workspace-wrap workspace-main"><WorkspaceSkeleton label="학기 사역 데이터를 불러오는 중입니다." rows={7} variant="page" /></main>
  </div></WorkspaceAccessGate>;
}
