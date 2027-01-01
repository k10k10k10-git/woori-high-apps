/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MinistryRoles } from "@/features/portal/accessPolicy";

const mocks = vi.hoisted(() => ({
  params: {} as Record<string, string>, query: "",
  auth: { user: { uid: "pastor" }, loading: false, roleError: null, roles: { semester: "pastor", retreat: "none" } as MinistryRoles, teamMemberships: {} },
}));
vi.mock("next/navigation", () => ({ useParams: () => mocks.params, useSearchParams: () => new URLSearchParams(mocks.query), notFound: vi.fn() }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mocks.auth }));
vi.mock("./teamContacts", () => ({ fetchTeamRosterContacts: vi.fn() }));
vi.mock("@/app/semester/[id]/AttendanceTab", () => ({ default: () => null }));
vi.mock("@/app/semester/[id]/CurriculumTab", () => ({ default: () => null }));
vi.mock("@/app/semester/[id]/ArchiveTab", () => ({ default: () => null }));
vi.mock("@/features/semester/db", () => {
  const wait = () => () => {};
  return { subscribeSemesters: wait, getSemesterIds: vi.fn(), refreshSemesterList: vi.fn(), subscribeSemesterMeta: wait, subscribeTeams: wait, subscribeTrainingClasses: wait, subscribeSessions: wait, subscribeApplications: wait, subscribeApplicationsPrivate: wait, subscribeClassesByYear: wait, subscribeStaffByYear: wait };
});

import TeamLoading from "@/app/teams/[team]/terms/[semesterId]/[section]/loading";
import TeamPage from "@/app/teams/[team]/terms/[semesterId]/[section]/page";
import TrainingLoading from "@/app/training/terms/[semesterId]/[section]/loading";
import TrainingPage from "@/app/training/terms/[semesterId]/[section]/page";

afterEach(() => { cleanup(); mocks.query = ""; mocks.auth.roles = { semester: "pastor", retreat: "none" }; });

it.each([["media", "pastor", ""], ["praise", "pastor", "praiseWorkspace=w1&praiseMeeting=m1"], ["media", "staff", ""]] as const)("%s 팀 학기 로딩 화면은 실제 화면의 첫 모습과 같다(%s)", async (team, semester, query) => {
  mocks.params = { team, semesterId: "2026-2", section: "curriculum" };
  mocks.query = query;
  mocks.auth.roles = { semester, retreat: "none" };
  const loading = render(<TeamLoading />).container.innerHTML;
  cleanup();
  const page = render(await TeamPage({ params: Promise.resolve(mocks.params as { team: string; semesterId: string; section: string }) })).container.innerHTML;
  expect(loading).toBe(page);
});

it.each(["pastor", "staff"] as const)("훈련 학기 로딩 화면은 실제 화면의 첫 모습과 같다(%s)", async (semester) => {
  mocks.params = { semesterId: "2026-2", section: "attendance" };
  mocks.auth.roles = { semester, retreat: "none" };
  const loading = render(<TrainingLoading />).container.innerHTML;
  cleanup();
  const page = render(await TrainingPage({ params: Promise.resolve(mocks.params as { semesterId: string; section: string }) })).container.innerHTML;
  expect(loading).toBe(page);
});

it("누른 구역 단추가 로딩 중에 바로 현재 구역으로 보인다", () => {
  mocks.params = { team: "media", semesterId: "2026-2", section: "roster" };
  const view = render(<TeamLoading />);
  expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("명단");
  expect(screen.getByRole("status")).toHaveTextContent("팀 학기 정보를 불러오는 중입니다.");
  view.unmount();
  mocks.params = { semesterId: "2026-2", section: "curriculum" };
  render(<TrainingLoading />);
  expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("커리큘럼");
});
