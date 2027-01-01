/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MinistryRoles } from "@/features/portal/accessPolicy";
import type { TeamMemberships } from "./teamModel";

const mocks = vi.hoisted(() => ({
  applications: vi.fn(), private: vi.fn(), contacts: vi.fn(), stopped: vi.fn(),
  auth: { user: { uid: "pastor" }, loading: false, roleError: null, roles: {} as MinistryRoles, teamMemberships: {} as TeamMemberships },
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mocks.auth }));
vi.mock("./teamContacts", () => ({ fetchTeamRosterContacts: mocks.contacts }));
vi.mock("@/app/semester/[id]/AttendanceTab", () => ({ default: () => <p>합성 출석부</p> }));
vi.mock("@/app/semester/[id]/CurriculumTab", () => ({ default: () => <p>합성 커리큘럼</p> }));
vi.mock("@/app/semester/[id]/ArchiveTab", () => ({ default: () => <p>합성 자료</p> }));
vi.mock("@/features/semester/db", () => ({
  subscribeSemesters: () => () => {}, getSemesterIds: vi.fn(), refreshSemesterList: vi.fn(),
  subscribeSemesterMeta: (_id: string, cb: (v: unknown) => void) => { cb({ title: "가상 학기" }); return () => {}; },
  subscribeTeams: (_id: string, cb: (v: unknown) => void) => { cb([{ id: "team-1", teamKey: "media", name: "미디어팀", color: "", order: 1 }]); return () => {}; },
  subscribeTrainingClasses: (_id: string, cb: (v: unknown) => void) => { cb([]); return () => {}; },
  subscribeSessions: (_id: string, cb: (v: unknown) => void) => { cb([]); return () => {}; },
  subscribeApplications: mocks.applications,
  subscribeApplicationsPrivate: mocks.private,
}));
import TeamTermWorkspace from "./TeamTermWorkspace";

const people = [
  { id: "1부_s1", studentId: "s1", name: "가상 팀원", bu: "1부", grade: 2, class: 2, teamId: "team-1", status: "배치" },
  { id: "1부_s2", studentId: "s2", name: "번호 없는 팀원", bu: "1부", grade: 2, class: 2, teamId: "team-1", status: "배치" },
];
const arrivePrivate = (value: unknown) => act(() => mocks.private.mock.calls.at(-1)![1](value));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.roles = { semester: "pastor", retreat: "none" };
  mocks.auth.teamMemberships = {};
  mocks.applications.mockImplementation((_id, cb) => { cb(people); return () => {}; });
  mocks.private.mockReturnValue(mocks.stopped);
  mocks.contacts.mockReturnValue(new Promise(() => {}));
});
afterEach(cleanup);

describe("사역팀 학기의 명단 전용 자료", () => {
  it.each([["overview", "확정 명단"], ["attendance", "합성 출석부"], ["curriculum", "합성 커리큘럼"], ["records", "합성 자료"]] as const)("%s 구역은 연락처와 신청 개인정보를 읽지 않고 필수 자료만으로 열린다", (section, text) => {
    render(<TeamTermWorkspace teamKey="media" semesterId="2026-2" section={section} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(mocks.private).not.toHaveBeenCalled();
    expect(mocks.contacts).not.toHaveBeenCalled();
  });

  it("필수 자료가 온 뒤에야 명단 전용 자료를 읽는다", () => {
    mocks.applications.mockReturnValue(() => {});
    render(<TeamTermWorkspace teamKey="media" semesterId="2026-2" section="roster" />);
    expect(mocks.private).not.toHaveBeenCalled();
    expect(mocks.contacts).not.toHaveBeenCalled();
    act(() => mocks.applications.mock.calls[0][1](people));
    expect(mocks.private).toHaveBeenCalledOnce();
    expect(mocks.contacts).toHaveBeenCalledOnce();
  });

  it("두 자료가 다 올 때까지 이름만 먼저 보이고 연락처는 불러오는 중으로 둔다", async () => {
    let resolve!: (value: unknown) => void;
    mocks.contacts.mockReturnValue(new Promise((done) => { resolve = done; }));
    render(<TeamTermWorkspace teamKey="media" semesterId="2026-2" section="roster" />);
    expect(screen.getByText("가상 팀원")).toBeInTheDocument();
    expect(screen.getAllByText("불러오는 중")).toHaveLength(2);
    await act(async () => resolve({ "1부_s1": { phone: "010-1111-1111" } }));
    expect(screen.queryByText("010-1111-1111")).not.toBeInTheDocument();
    expect(screen.queryByText("연락처 없음")).not.toBeInTheDocument();
    arrivePrivate({ "1부_s1": { phone: "010-2222-2222" } });
    expect(screen.getByRole("link", { name: "010-2222-2222" })).toBeInTheDocument();
    expect(screen.getByText("연락처 없음")).toBeInTheDocument();
    expect(screen.queryByText("불러오는 중")).not.toBeInTheDocument();
  });

  it("연락처가 실패하면 오류로 알리고 연락처 없음으로 단정하지 않는다", async () => {
    mocks.contacts.mockRejectedValue(new Error("내부 오류 문구"));
    render(<TeamTermWorkspace teamKey="media" semesterId="2026-2" section="roster" />);
    arrivePrivate({});
    expect(await screen.findByRole("alert")).toHaveTextContent("팀 연락처");
    expect(screen.getByText("가상 팀원")).toBeInTheDocument();
    expect(screen.getAllByText("연락처 확인 못 함")).toHaveLength(2);
    expect(screen.queryByText("연락처 없음")).not.toBeInTheDocument();
  });

  it("명단을 벗어나면 구독과 요청을 끊고 화면 복귀 때도 연락처를 다시 읽지 않는다", () => {
    const view = render(<TeamTermWorkspace teamKey="media" semesterId="2026-2" section="roster" />);
    const signal = mocks.contacts.mock.calls[0][3] as AbortSignal;
    view.rerender(<TeamTermWorkspace teamKey="media" semesterId="2026-2" section="attendance" />);
    expect(mocks.stopped).toHaveBeenCalledOnce();
    expect(signal.aborted).toBe(true);
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(mocks.contacts).toHaveBeenCalledOnce();
  });

  it("일반 팀원에게는 팀 연락처만 읽고 신청 개인정보 경로는 구독하지 않는다", async () => {
    mocks.auth.roles = { semester: "media", retreat: "none" };
    mocks.auth.teamMemberships = { media: { role: "staff", active: true } };
    mocks.contacts.mockResolvedValue({ "1부_s1": { phone: "010-1111-1111" } });
    render(<TeamTermWorkspace teamKey="media" semesterId="2026-2" section="roster" />);
    expect(await screen.findByRole("link", { name: "010-1111-1111" })).toBeInTheDocument();
    expect(mocks.private).not.toHaveBeenCalled();
  });
});
