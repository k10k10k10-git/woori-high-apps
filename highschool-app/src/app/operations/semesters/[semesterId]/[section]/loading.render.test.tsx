/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MinistryRoles } from "@/features/portal/accessPolicy";
import type { TeamMemberships } from "@/features/teams/teamModel";

const mocks = vi.hoisted(() => ({
  params: { semesterId: "2026-2", section: "curriculum" }, mobile: false,
  auth: { user: { uid: "pastor" } as { uid: string } | null, loading: false, roleError: null, roles: { semester: "pastor", retreat: "none" } as MinistryRoles, teamMemberships: {} as TeamMemberships },
}));
vi.mock("next/navigation", () => ({ useParams: () => mocks.params, useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), notFound: () => { throw new Error("not found"); } }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/context/ViewModeContext", () => ({ useViewMode: () => ({ isMobileView: mocks.mobile }) }));
// 어느 구독도 응답하지 않는다 — 실제 화면의 첫 로딩 모습이다.
vi.mock("@/features/semester/db", () => {
  const wait = () => () => {};
  return { subscribeSemesterMeta: wait, subscribeTeams: wait, subscribeSessions: wait, subscribeApplications: wait, subscribeTrainingClasses: wait,
    subscribeAllAttendance: wait, subscribeCompletion: wait, subscribeArchiveLinks: wait,
    subscribeClassesByYear: wait, subscribeStaffByYear: wait, subscribeApplicationsPrivate: wait };
});
for (const tab of ["IntakeTab", "AssignTab", "AttendanceTab", "CurriculumTab", "ArchiveTab", "SettingsTab"]) vi.doMock(`@/app/semester/[id]/${tab}`, () => ({ default: () => null }));

import Loading from "./loading";
const { default: Page } = await import("./page");

afterEach(() => {
  cleanup();
  mocks.params = { semesterId: "2026-2", section: "curriculum" };
  mocks.mobile = false;
  Object.assign(mocks.auth, { user: { uid: "pastor" }, loading: false, roles: { semester: "pastor", retreat: "none" }, teamMemberships: {} });
});

function frame(container: HTMLElement) {
  return {
    header: container.querySelector("header")?.textContent,
    headerClasses: [...container.querySelectorAll("header div, header h1")].map((node) => node.className),
    tabs: [...container.querySelectorAll("header [role=tab]")].map((tab) => [tab.textContent, tab.getAttribute("aria-selected"), tab.className]),
    status: container.querySelector("main [role=status], main[role=status]")?.outerHTML,
  };
}

const roles: Array<[string, MinistryRoles["semester"], TeamMemberships]> = [
  ["교역자", "pastor", {}],
  ["담당 팀장(전체 조회)", "staff", { media: { role: "leader", active: true } }],
  ["권한 없는 팀원(담당 팀으로 이동)", "staff", { media: { role: "staff", active: true } }],
];
it.each(roles.flatMap((role) => [false, true].flatMap((mobile) => ["overview", "applications", "settings"].map((section) => [...role, mobile, section] as const))))(
  "%s(%s) 로딩 화면은 실제 화면의 첫 모습과 머리글·탭·안내가 같다 %o mobile=%s %s", async (_label, semester, memberships, mobile, section) => {
    mocks.auth.roles = { semester, retreat: "none" };
    mocks.auth.teamMemberships = memberships;
    mocks.mobile = mobile;
    mocks.params = { semesterId: "2026-2", section };
    const loading = frame(render(<Loading />).container);
    cleanup();
    const page = frame(render(await Page({ params: Promise.resolve(mocks.params) })).container);
    expect(page.status).toBeTruthy();
    expect(loading).toEqual(page);
  });

it("누른 구역의 탭이 로딩 중에 바로 선택돼 보인다", () => {
  const { container } = render(<Loading />);
  expect(container.querySelector('[role=tab][aria-selected="true"]')).toHaveTextContent("커리큘럼");
  expect(screen.getByText("학기 사역 데이터를 불러오는 중입니다.")).toBeInTheDocument();
});

it("로그인 확인 전에는 화면 이름만 안내하고 학기 메뉴를 보이지 않는다", () => {
  Object.assign(mocks.auth, { user: null, loading: true });
  const { container } = render(<Loading />);
  expect(container).toHaveTextContent("학기 운영 권한을 확인하고 있습니다");
  expect(container.querySelector("[role=tab]")).toBeNull();
});

it("없는 구역 주소는 계속 찾을 수 없음으로 처리한다", async () => {
  await expect(Page({ params: Promise.resolve({ semesterId: "2026-2", section: "toString" }) })).rejects.toThrow("not found");
});
