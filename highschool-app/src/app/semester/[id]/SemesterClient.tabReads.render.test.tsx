/** @vitest-environment jsdom */
// 학기 탭이 자료를 언제·몇 번 읽는지 — 신청·배치는 실제 화면으로 확인한다.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Sub = { name: string; key: string; receive: (value: unknown) => void; fail: (error: Error) => void; live: boolean };
const mock = vi.hoisted(() => ({
  subs: [] as unknown[],
  auto: true,
  auth: {} as Record<string, unknown>,
  toast: vi.fn(),
}));
const subs = mock.subs as Sub[];

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mock.auth }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: mock.toast, uiConfirm: vi.fn() }) }));
vi.mock("@/context/ViewModeContext", () => ({ useViewMode: () => ({ isMobileView: false }) }));
vi.mock("@/features/semester/db", async () => {
  const { makeAppKey } = await import("@/features/semester/applicant");
  const student = (sid: string) => `${sid} 학생`;
  const initial: Record<string, (key: string) => unknown> = {
    meta: (sid) => ({ title: `${sid} 학기` }),
    teams: () => [{ id: "praise", name: "찬양팀", order: 1, color: "bg-green-100" }],
    sessions: () => [],
    trainingClasses: () => [],
    applications: (sid) => [{ id: "1_s1", studentId: "s1", bu: "1부", grade: 1, class: 1, name: student(sid), status: "배치", teamId: "praise", createdAt: "2026-09-01" }],
    classes: (year) => [{ classKey: "1-1-1", students: { s1: { name: `${year} 명단 학생`, phone: "명단 연락처" } } }],
    staff: () => [],
    private: (sid) => ({ "1_s1": { phone: `${sid} 신청 연락처` } }),
    archive: () => [],
  };
  const subscribe = (name: string) => (key: string, receive: (value: unknown) => void, fail: (error: Error) => void) => {
    const sub = { name, key, receive, fail, live: true };
    mock.subs.push(sub);
    if (mock.auto) receive(initial[name](key));
    return () => { sub.live = false; };
  };
  return {
    makeAppKey, describeApplicant: () => "1부 1학년", updateApplication: vi.fn(), upsertApplication: vi.fn(), removeApplication: vi.fn(),
    subscribeSemesterMeta: subscribe("meta"), subscribeTeams: subscribe("teams"), subscribeSessions: subscribe("sessions"),
    subscribeTrainingClasses: subscribe("trainingClasses"), subscribeApplications: subscribe("applications"),
    subscribeClassesByYear: subscribe("classes"), subscribeStaffByYear: subscribe("staff"), subscribeApplicationsPrivate: subscribe("private"),
    subscribeAllAttendance: vi.fn(() => () => {}), subscribeCompletion: vi.fn(() => () => {}), subscribeArchiveLinks: subscribe("archive"),
  };
});
vi.mock("./AttendanceTab", () => ({ default: () => <output>출석 화면</output> }));
vi.mock("./CurriculumTab", () => ({ default: () => null }));
vi.mock("./ArchiveTab", () => ({ default: () => null }));
vi.mock("./SettingsTab", () => ({ default: () => null }));

import SemesterClient from "./SemesterClient";

const SHARED = ["classes", "staff", "private"];
const shared = () => subs.filter((sub) => SHARED.includes(sub.name));
const last = (name: string) => subs.filter((sub) => sub.name === name).at(-1)!;
const openTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const central = (uid = "pastor") => ({ user: { uid }, loading: false, roleError: null, roles: { semester: "pastor", retreat: "none" }, teamMemberships: {} });

beforeEach(() => {
  subs.length = 0;
  mock.auto = true;
  mock.auth = central();
  window.history.replaceState(null, "", "/semester/2026-2");
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("신청과 배치를 오가도 공통 자료를 한 번만 읽고 학기 화면을 떠날 때 놓는다", () => {
  const view = render(<SemesterClient semesterId="2026-2" initialTab="신청" />);
  expect(screen.getByText("본인 2026-2 신청 연락처")).toBeInTheDocument();
  expect(shared().map((sub) => sub.name).sort()).toEqual([...SHARED].sort());
  mock.auto = false; // 다시 읽는다면 응답이 늦는 상황
  openTab("배치");
  fireEvent.click(screen.getByRole("button", { name: "명단 상세" }));
  expect(screen.getByText("본인 2026-2 신청 연락처")).toBeInTheDocument();
  openTab("출석");
  openTab("신청 및 삭제");
  expect(screen.getByText("본인 2026-2 신청 연락처")).toBeInTheDocument();
  expect(screen.queryByText(/불러오는 중/)).not.toBeInTheDocument();
  expect(shared()).toHaveLength(3);
  expect(shared().every((sub) => sub.live)).toBe(true);
  view.unmount();
  expect(subs.every((sub) => !sub.live)).toBe(true);
});

it("신청·배치를 열지 않으면 명단과 신청 상세를 읽지 않는다", () => {
  render(<SemesterClient semesterId="2026-2" initialTab="출석" />);
  openTab("커리큘럼");
  openTab("아카이브");
  expect(shared()).toEqual([]);
});

it("연결된 팀장은 신청 주소로 들어와도 신청 상세를 읽지 않는다", () => {
  mock.auth = { ...central("leader"), roles: { semester: "leader", retreat: "none" }, teamMemberships: { media: { role: "leader", active: true, semesters: { "2026-2": true } } } };
  render(<SemesterClient semesterId="2026-2" initialTab="신청" />);
  expect(screen.getByText("출석 화면")).toBeInTheDocument();
  expect(shared()).toEqual([]);
});

it("신청 자료는 학기 기본 자료와 함께 읽기 시작하지만 기본 자료 전에는 화면을 열지 않는다", () => {
  mock.auto = false;
  render(<SemesterClient semesterId="2026-2" initialTab="신청" />);
  expect(shared().map((sub) => sub.name).sort()).toEqual([...SHARED].sort());
  act(() => { last("classes").receive([]); last("staff").receive([]); last("private").receive({}); });
  expect(screen.queryByRole("textbox", { name: "이름으로 찾기" })).not.toBeInTheDocument();
  act(() => {
    last("meta").receive({ title: "학기" });
    for (const name of ["teams", "sessions", "applications", "trainingClasses"]) last(name).receive([]);
  });
  expect(screen.getByRole("textbox", { name: "이름으로 찾기" })).toBeInTheDocument();
  expect(shared()).toHaveLength(3);
});

it("학기가 바뀌면 이전 학기 값을 버리고 늦게 온 응답도 무시한다", () => {
  const view = render(<SemesterClient semesterId="2026-2" initialTab="신청" />);
  const old = shared();
  mock.auto = false;
  view.rerender(<SemesterClient semesterId="2027-1" initialTab="신청" />);
  expect(screen.queryByText(/2026-2 신청 연락처/)).not.toBeInTheDocument();
  expect(old.every((sub) => !sub.live)).toBe(true);
  act(() => {
    last("meta").receive({ title: "새 학기" });
    for (const name of ["teams", "sessions", "trainingClasses"]) last(name).receive([]);
    last("applications").receive([{ id: "1_s1", studentId: "s1", bu: "1부", grade: 1, class: 1, name: "새 학기 학생", status: "접수", createdAt: "2027-03-01" }]);
  });
  act(() => { old.find((sub) => sub.name === "private")!.receive({ "1_s1": { phone: "2026-2 신청 연락처" } }); old.find((sub) => sub.name === "classes")!.receive([{ classKey: "1-1-1", students: { s1: { name: "이전 학생" } } }]); });
  expect(screen.queryByText("이전 학생")).not.toBeInTheDocument();
  expect(screen.queryByText(/2026-2 신청 연락처/)).not.toBeInTheDocument();
  expect(screen.getByText(/명단\(2027\) 불러오는 중/)).toBeInTheDocument();
});

it("계정이 바뀌면 열지 않은 새 계정에는 이전 계정의 구독과 값을 넘기지 않는다", () => {
  const view = render(<SemesterClient semesterId="2026-2" initialTab="출석" />);
  openTab("신청 및 삭제");
  expect(shared()).toHaveLength(3);
  mock.auth = central("another");
  view.rerender(<SemesterClient semesterId="2026-2" initialTab="출석" />);
  expect(screen.getByText("출석 화면")).toBeInTheDocument();
  expect(shared()).toHaveLength(3);
  expect(shared().every((sub) => !sub.live)).toBe(true);
});

it("신청 상세가 오기 전에는 접수 창을 열지 않아 빈 연락처로 덮어쓰지 않는다", () => {
  mock.auto = false;
  render(<SemesterClient semesterId="2026-2" initialTab="신청" />);
  act(() => {
    last("meta").receive(null);
    for (const name of ["teams", "sessions", "trainingClasses", "staff"]) last(name).receive([]);
    last("applications").receive([{ id: "1_s1", studentId: "s1", bu: "1부", grade: 1, class: 1, name: "명단 학생", status: "접수", createdAt: "2026-09-01" }]);
    last("classes").receive([{ classKey: "1-1-1", students: { s1: { name: "명단 학생" } } }]);
  });
  const row = screen.getByRole("button", { name: /명단 학생/ });
  expect(row).toBeDisabled();
  act(() => last("private").receive({ "1_s1": { phone: "신청 연락처", motive: "지원 동기" } }));
  expect(row).toBeEnabled();
  fireEvent.click(row);
  expect(screen.getByDisplayValue("신청 연락처")).toBeInTheDocument();
  expect(screen.getByDisplayValue("지원 동기")).toBeInTheDocument();
});

it("공통 자료를 읽지 못하면 다시 불러오기나 탭 재진입으로 다시 읽는다", () => {
  render(<SemesterClient semesterId="2026-2" initialTab="신청" />);
  act(() => last("private").fail(new Error("연결 실패")));
  expect(screen.getByText(/명단 로드 오류/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(shared()).toHaveLength(6);
  expect(screen.queryByText(/명단 로드 오류/)).not.toBeInTheDocument();
  act(() => last("private").fail(new Error("연결 실패")));
  openTab("배치");
  expect(shared()).toHaveLength(9);
  expect(shared().filter((sub) => sub.live)).toHaveLength(3);
});
