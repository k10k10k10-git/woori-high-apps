import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { UIProvider } from "@/context/UIContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ViewModeProvider } from "@/context/ViewModeContext";
import AnnualFinanceTab from "@/features/finance/AnnualFinanceTab";
import AttendanceBookTab from "@/features/sundayMinistry/AttendanceBookTab";
import { AdminChangesTab } from "@/features/sundayMinistry/SundayMinistryTabs";
import { subscribeSundayAdminChanges } from "./serviceMocks";
import type { SundayAdminChange } from "@/features/sundayMinistry/model";
import TeamWorkspace from "@/features/teams/TeamWorkspace";
import TeamsHome from "@/features/teams/TeamsHome";
import SiteHelp from "@/features/library/SiteHelp";
import LibraryHome from "@/features/library/LibraryHome";
import CurriculumTab from "@/app/semester/[id]/CurriculumTab";
import AttendanceTab from "@/app/semester/[id]/AttendanceTab";
import ArchiveTab from "@/app/semester/[id]/ArchiveTab";
import { SemesterEditProvider } from "@/features/semester/EditContext";
import type { Team } from "@/features/semester/types";
import { HomeStart } from "@/features/portal/HomeStart";
import { canAccessOperationsCenter, canEditTeam } from "@/features/teams/teamModel";
import { canManageRolesOf } from "@/features/portal/accessPolicy";
import { sundayTeamOf } from "@/features/portal/featureCatalog";
import GlobalPortalHeader from "@/features/portal/GlobalPortalHeader";
import PortalHome from "@/features/portal/PortalHome";
import MyPageModal, { type MyPageTab } from "@/features/portal/MyPageModal";
import ProgramPreparationClient from "@/app/retreat/[id]/programs/ProgramPreparationClient";
import RetreatAreaNav from "@/features/portal/RetreatAreaNav";
import VacationHome from "@/features/portal/VacationHome";
import type { Retreat } from "@/lib/types";
import OperationsHome from "@/features/operations/OperationsHome";
import AccountsPage from "@/features/operations/AccountsPage";
import MeetingsHome from "@/features/meetings/MeetingsHome";
import OperationsGate from "@/features/operations/OperationsGate";
import { PraiseAttendance } from "@/features/praise/components/PraiseAttendance";
import { praiseFixture } from "@/features/praise/components/praiseTestFixtures";
import type { PraiseCommand, PraiseView } from "@/features/praise/types";
import { qa, setQaAuth, useAuth, subscribeTeams, semesterFixture } from "./mocks";
import "@/app/globals.css";
import "@/app/type-roles.css";
import "@/app/portal-surfaces.css";
import "@/app/theme-compat.css";
import "@/app/interaction-controls.css";
import "@/app/team-first.css";
import "@/app/program-preparation.css";
import "@/app/operations-tables.css";
import "@/app/my-page-workspace.css";
import "@/features/praise/praise.css";

declare global {
  interface Window { __NEW_STAFF_QA__: typeof qa & { setAuth: typeof setQaAuth }; }
}

const params = new URLSearchParams(window.location.search);
document.documentElement.dataset.theme = params.get("theme") ?? "light";
document.documentElement.style.colorScheme = params.get("theme") ?? "light";
// 합성 화면은 새 위계로 검사한다. ?scale=legacy 로 옛 모습과 견준다.
if (params.get("scale") !== "legacy") document.documentElement.dataset.typeScale = "roles";
window.__NEW_STAFF_QA__ = Object.assign(qa, { setAuth: setQaAuth });
// Next primitive의 이동 기록만 대체한다. 모달 닫기와 권한 판정은 실제 구현이다.
qa.recordLinkNavigation = params.get("scenario") === "actualMyPage";

function Attendance() {
  const [view, setView] = useState<PraiseView>(() => {
    const initial = praiseFixture();
    initial.attendance = { "meeting-1": { "student-1": { status: "PRESENT", revision: 5, groupVersionId: "groups-1", updatedAt: 1788656400000, updatedBy: "manager-uid" } } };
    return initial;
  });
  async function execute(command: PraiseCommand) {
    qa.writes.push(command);
    if (command.type === "attendance.set" || command.type === "attendance.batch") {
      const entries = command.type === "attendance.batch" ? command.entries : [command];
      setView((current) => ({ ...current, attendance: { ...current.attendance, [command.meetingId]: {
        ...current.attendance[command.meetingId],
        ...Object.fromEntries(entries.map(({ personId, status, expectedRevision }) => [personId,
          { status, revision: expectedRevision + 1, groupVersionId: "groups-1", updatedAt: Date.now(), updatedBy: "synthetic-actor" },
        ])),
      } } }));
    }
    return true;
  }
  return <div className="praise-workspace"><PraiseAttendance view={view} meeting={view.meetings[0]} execute={execute} busy={false} quickEntry /></div>;
}

function HomeGuide() {
  const { roles, teamMemberships } = useAuth();
  const viewOnly = !canEditTeam("praise", roles, teamMemberships);
  return <main className="team-first-page"><h1>합성 홈 업무 안내</h1><HomeStart roleLabel={viewOnly ? "찬양팀 조회자" : "찬양팀 스탭"} viewOnly={viewOnly} entry={{ href: "/teams/praise", title: "찬양팀 업무 시작", description: "합성 팀 업무를 시작합니다." }} /></main>;
}

function RestrictedMountProbe() {
  useEffect(() => { qa.childMounts += 1; qa.subscriptions.push("protected-child-mount-probe"); }, []);
  return <main><h1>합성 제한 데이터 자녀</h1></main>;
}

function OperationsMountProbe() {
  const { roles } = useAuth();
  return <OperationsGate allowed={canManageRolesOf(roles)}><RestrictedMountProbe /></OperationsGate>;
}

function MyPageFixture() {
  const [opened, setOpened] = useState(false);
  return <main className="team-first-page">
    <h1>합성 마이페이지 검증</h1>
    <button type="button" className="btn-primary" onClick={() => setOpened(true)}>마이페이지 열기</button>
    {opened && <MyPageModal initialTab={(params.get("tab") ?? "dashboard") as MyPageTab} onClose={() => { qa.closeCalls += 1; setOpened(false); }} />}
  </main>;
}

function SemesterFixture({ tab }: { tab: string }) {
  const { roles, teamMemberships } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  useEffect(() => subscribeTeams("2026-2", (items) => setTeams(items as Team[])), []);
  const props = { ...semesterFixture, sid: "2026-2", teams,
    operationsBaseHref: canAccessOperationsCenter(roles, teamMemberships) ? "/operations/semesters/2026-2" : undefined,
    sessions: params.get("empty") === "sessions" ? [] : semesterFixture.sessions,
    applications: params.get("empty") === "applications" ? [] : semesterFixture.applications,
  };
  return <SemesterEditProvider canEdit={roles.semester === "superAdmin"}>
    <main className="team-first-page"><h1>합성 학기 업무 검증</h1>
      {tab === "actualCurriculum" ? <CurriculumTab {...props} />
        : tab === "actualAttendance" ? <AttendanceTab {...props} teamById={new Map(teams.map((team) => [team.id, team]))} />
          : <ArchiveTab sid="2026-2" />}
    </main>
  </SemesterEditProvider>;
}

function AdminFixture() {
  const [year, setYear] = useState(2026);
  const [tab, setTab] = useState(params.get("tab") ?? "출석부");
  const [busy, setBusy] = useState(false);
  const [changes, setChanges] = useState<SundayAdminChange[]>([]);
  useEffect(() => subscribeSundayAdminChanges(items => setChanges(items as SundayAdminChange[]), undefined, year), [year]);
  return <main className="team-first-page"><h1>행정팀 합성 화면 검증</h1><nav className="workspace-tabs" role="tablist" aria-label="행정 업무 탭">{["출석부", "행정 변동 사항", "연간 회계"].map(name => <button className="workspace-tab" role="tab" aria-selected={tab === name} key={name} disabled={busy} onClick={() => setTab(name)}>{name}</button>)}</nav><label>업무 연도<select aria-label="행정 업무 연도" className="form-control w-auto my-4" disabled={busy} value={year} onChange={e => setYear(Number(e.target.value))}><option value={2025}>2025년</option><option value={2026}>2026년</option></select></label>{tab === "출석부" ? <AttendanceBookTab year={year} /> : tab === "행정 변동 사항" ? <AdminChangesTab changes={changes} year={year} /> : <AnnualFinanceTab year={year} onBusyChange={setBusy} />}</main>;
}

function VacationFixture() {
  const { roles } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const retreats: Retreat[] = [
    { id: "synthetic-retreat", name: "합성 가을 수련회", year: 2026, createdAt: 2, sheetId: "", sheetGid: "", groupCount: 1 },
    { id: "synthetic-winter", name: "합성 겨울 수련회", year: 2026, createdAt: 1, sheetId: "", sheetGid: "", groupCount: 1 },
  ];
  return <VacationHome mode="admin" roles={roles} retreats={retreats} periods={[{ retreatId: "synthetic-retreat", startDate: "2026-10-16", endDate: "2026-10-18" }, { retreatId: "synthetic-winter", startDate: "2026-01-23", endDate: "2026-01-25" }]} selectedId={selectedId} onSelect={setSelectedId} lockedIds={new Set(["synthetic-retreat"])} />;
}

function Fixture() {
  const pathname = window.location.pathname;
  const teamMatch = /^\/teams\/([^/]+)$/.exec(pathname);
  const scenario = params.get("scenario") ?? (pathname === "/library/help" ? "help" : pathname === "/teams" ? "teams" : pathname === "/operations" ? "operations" : "team");
  const teamKey = sundayTeamOf(params.get("team") ?? teamMatch?.[1] ?? "praise")?.key ?? "praise";
  const showHeader = scenario === "header" || scenario === "actualHome" || scenario === "actualProgram" || scenario === "actualVacation" || scenario === "actualAccounts" || scenario === "actualMeetings" || pathname.startsWith("/teams") || pathname === "/operations";
  const content = <>
    {showHeader && <GlobalPortalHeader />}
    <p className="sr-only" role="note">이 화면은 실제 인증과 운영 DB를 연결하지 않는 합성 UI 검증입니다.</p>
    {scenario === "attendance" ? <main className="team-first-page"><Attendance /></main>
      : scenario === "homeGuide" ? <HomeGuide />
      : scenario === "actualAdmin" ? <AdminFixture />
      : scenario === "actualAccounts" ? <AccountsPage />
      : scenario === "actualMeetings" ? <MeetingsHome />
      : scenario === "actualHome" ? <PortalHome />
      : scenario === "actualVacation" ? <VacationFixture />
      : scenario === "actualMyPage" ? <MyPageFixture />
      : scenario === "actualProgram" ? <ProgramPreparationClient />
      : scenario === "actualCurriculum" || scenario === "actualAttendance" || scenario === "actualArchive" ? <SemesterFixture tab={scenario} />
      : scenario === "actualLibrary" ? <LibraryHome />
      : scenario === "help" ? <SiteHelp />
      : scenario === "operations" ? <OperationsHome />
      : scenario === "operationsGateProbe" ? <OperationsMountProbe />
      : scenario === "retreatNav" ? <main className="team-first-page"><h1>합성 수련회 메뉴 검증</h1><RetreatAreaNav retreatId="synthetic-retreat" current="programs" adminAllowed={false} fieldAllowed={false} /></main>
      : scenario === "retreatNavSurface" ? <main className="team-first-page"><h1>합성 수련회 메뉴 표면 검증</h1><RetreatAreaNav retreatId="synthetic-retreat" tone="surface" adminAllowed={false} fieldAllowed={false} /></main>
      : scenario === "teams" || scenario === "header" ? <TeamsHome /> : <TeamWorkspace teamKey={teamKey} />}
  </>;
  return <UIProvider>
    {showHeader || scenario.startsWith("actual") ? <ThemeProvider><ViewModeProvider>{content}</ViewModeProvider></ThemeProvider> : content}
  </UIProvider>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
