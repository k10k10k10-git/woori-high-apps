/** @vitest-environment jsdom */
// 진짜 읽기 엔진(@/lib/rtdb)과 가짜 서버로, 학기 탭이 서버에 몇 번 묻는지 센다.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ server: null as unknown, mobile: false, data: {
  semesters: { "2026-2": {
    meta: { title: "2026 2학기" },
    teams: { praise: { name: "찬양팀", order: 1, color: "bg-green-100" } },
    sessions: { meeting: { date: "2026-09-12", type: "정규" } },
    trainingClasses: { two: { name: "2학년 훈련", color: "bg-blue-100" } },
    applications: { "1_s1": { studentId: "s1", bu: "1부", grade: 1, class: 1, name: "합성 학생", status: "배치", teamId: "praise", trainingClassId: "two", createdAt: "2026-09-01" } },
    attendance: { team: { meeting: { "1_s1": { s: "출석" } } } },
    archiveLinks: { doc: { title: "합성 자료", url: "https://example.invalid/doc", kind: "doc" } },
  } },
  semestersPrivate: { "2026-2": { applicationsPrivate: { "1_s1": { phone: "신청 연락처" } } } },
  classes: { 2026: { "1-1-1": { students: { s1: { name: "합성 학생" } } } } },
  teacherStaff: { 2026: { t1: { name: "합성 스탭" } } },
} }));
vi.mock("@/lib/supabase", async () => {
  const { FakeSupabase: Fake } = await import("@/lib/rtdb/testing/fakeSupabase");
  mock.server = new Fake(mock.data);
  return { getSupabase: () => mock.server };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/context/AuthContext", () => {
  const auth = { user: { uid: "pastor" }, loading: false, roleError: null, roles: { semester: "pastor", retreat: "none" }, teamMemberships: {} };
  return { useAuth: () => auth };
});
vi.mock("@/context/UIContext", () => {
  const ui = { toast: vi.fn(), uiConfirm: vi.fn() };
  return { useUI: () => ui };
});
vi.mock("@/context/ViewModeContext", () => ({ useViewMode: () => ({ isMobileView: mock.mobile }) }));

import type { FakeSupabase } from "@/lib/rtdb/testing/fakeSupabase";
import SemesterClient from "./SemesterClient";

const SID = "2026-2";
const server = mock.server as FakeSupabase;

/** 서버에 보낸 읽기 요청마다 그 안의 경로 */
const requests = () => server.calls
  .filter((call) => call.fn === "rtdb_get" || call.fn === "rtdb_get_many")
  .map((call) => (call.args.p_paths as string[] | undefined) ?? [call.args.p_path as string]);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 80)));
const openTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));

beforeEach(async () => {
  mock.mobile = false;
  window.history.replaceState(null, "", "/semester/2026-2");
  await settle();
  server.calls.length = 0;
});
afterEach(() => { cleanup(); });

it.each([
  ["출석", /합성 학생.*현재 출석/, 3],
  ["아카이브", /합성 자료/, 1],
  ["신청", /합성 학생/, 3],
])("%s 탭으로 들어오면 기본 자료와 탭 자료를 한 요청으로 읽는다", async (tab, shown, tabPaths) => {
  render(<SemesterClient semesterId={SID} initialTab={tab} />);
  await waitFor(() => expect(screen.getAllByRole(tab === "아카이브" ? "link" : "button", { name: shown }).length).toBeGreaterThan(0));
  await settle();
  expect(requests()).toHaveLength(1);
  expect(requests()[0]).toHaveLength(5 + tabPaths);
});

it("신청과 배치를 오가면 서버에 다시 묻지 않는다", async () => {
  render(<SemesterClient semesterId={SID} initialTab="신청" />);
  await screen.findByText("본인 신청 연락처");
  await settle();
  const before = requests().length;
  openTab("배치");
  await settle();
  openTab("신청 및 삭제");
  expect(screen.getByText("본인 신청 연락처")).toBeInTheDocument();
  await settle();
  expect(requests()).toHaveLength(before);
});

it("모바일 주차별 체크로 들어오면 쓰지 않을 전체 출석을 읽지 않는다", async () => {
  mock.mobile = true;
  render(<SemesterClient semesterId={SID} initialTab="출석" />);
  await screen.findByRole("button", { name: "합성 학생 지각" });
  await settle();
  expect(requests().flat().filter((path) => path.endsWith("/completion"))).toEqual([]);
});
