/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  applications: vi.fn(), private: vi.fn(), classes: vi.fn(), staff: vi.fn(), stopped: vi.fn(),
  auth: { user: { uid: "pastor" }, loading: false, roleError: null, roles: { semester: "pastor", retreat: "none" }, teamMemberships: {} },
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/app/semester/[id]/AttendanceTab", () => ({ default: () => <p>합성 출석부</p> }));
vi.mock("@/app/semester/[id]/CurriculumTab", () => ({ default: () => <p>합성 커리큘럼</p> }));
vi.mock("@/features/semester/db", () => ({
  subscribeSemesterMeta: (_id: string, cb: (v: unknown) => void) => { cb({ title: "훈련 학기" }); return () => {}; },
  subscribeTeams: (_id: string, cb: (v: unknown) => void) => { cb([]); return () => {}; },
  subscribeTrainingClasses: (_id: string, cb: (v: unknown) => void) => { cb([{ id: "class", name: "2학년 훈련" }]); return () => {}; },
  subscribeSessions: (_id: string, cb: (v: unknown) => void) => { cb([]); return () => {}; },
  subscribeApplications: mocks.applications,
  subscribeApplicationsPrivate: mocks.private,
  subscribeClassesByYear: mocks.classes,
  subscribeStaffByYear: mocks.staff,
}));
import TrainingTermWorkspace from "./TrainingTermWorkspace";

const people = [
  { id: "1부_s1", studentId: "s1", name: "가상 학생", bu: "1부", grade: 2, class: 2, trainingClassId: "class", status: "배치" },
  { id: "1부_s2", studentId: "s2", name: "번호 없는 학생", bu: "1부", grade: 2, class: 2, trainingClassId: "class", status: "배치" },
];
const rosterSources = [mocks.private, mocks.classes, mocks.staff];
/** 구독 함수의 성공·실패 콜백을 시험이 원하는 때에 부른다. */
const arrive = (source: typeof mocks.private, value: unknown) => act(() => source.mock.calls.at(-1)![1](value));
const reject = (source: typeof mocks.private) => act(() => source.mock.calls.at(-1)![2](new Error("내부 오류 문구")));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.roles = { semester: "pastor", retreat: "none" };
  mocks.applications.mockImplementation((_id, cb) => { cb(people); return () => {}; });
  rosterSources.forEach((source) => source.mockReturnValue(mocks.stopped));
});
afterEach(cleanup);

describe("훈련 학기의 명단 전용 자료", () => {
  it.each([["overview", "훈련 명단"], ["attendance", "합성 출석부"], ["curriculum", "합성 커리큘럼"]] as const)("%s 구역은 명단 전용 자료를 읽지 않고 필수 자료만으로 열린다", (section, text) => {
    render(<TrainingTermWorkspace semesterId="2026-2" section={section} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText("훈련 학기 정보를 불러오는 중입니다.")).not.toBeInTheDocument();
    rosterSources.forEach((source) => expect(source).not.toHaveBeenCalled());
  });

  it("필수 자료가 온 뒤에야 명단 전용 자료를 구독해 한 요청으로 묶이지 않게 한다", () => {
    mocks.applications.mockReturnValue(() => {});
    render(<TrainingTermWorkspace semesterId="2026-2" section="roster" />);
    rosterSources.forEach((source) => expect(source).not.toHaveBeenCalled());
    arrive(mocks.applications, people);
    rosterSources.forEach((source) => expect(source).toHaveBeenCalledOnce());
    expect(mocks.classes.mock.calls[0][0]).toBe("2026");
  });

  it("세 자료가 다 올 때까지 이름만 먼저 보이고 연락처는 불러오는 중으로 둔다", () => {
    render(<TrainingTermWorkspace semesterId="2026-2" section="roster" />);
    expect(screen.getAllByText("가상 학생")).toHaveLength(2);
    expect(screen.getAllByText("불러오는 중")).toHaveLength(4);
    arrive(mocks.classes, [{ classKey: "1부_2_2", students: { s1: { name: "가상 학생", phone: "010-1111-1111" } } }]);
    arrive(mocks.staff, []);
    // 신청서 수정값이 남았으므로 원장의 옛 번호를 먼저 보이지 않는다.
    expect(screen.queryByText("010-1111-1111")).not.toBeInTheDocument();
    expect(screen.queryByText("연락처 없음")).not.toBeInTheDocument();
    arrive(mocks.private, { "1부_s1": { phone: "010-2222-2222" } });
    expect(screen.getAllByRole("link", { name: "010-2222-2222" })).toHaveLength(2);
    expect(screen.getAllByText("연락처 없음")).toHaveLength(2);
    expect(screen.queryByText("불러오는 중")).not.toBeInTheDocument();
  });

  it("명단 전용 자료가 실패하면 오류로 알리고 이름은 남기며 연락처 없음으로 단정하지 않는다", () => {
    render(<TrainingTermWorkspace semesterId="2026-2" section="roster" />);
    arrive(mocks.private, { "1부_s1": { phone: "010-2222-2222" } });
    arrive(mocks.staff, []);
    reject(mocks.classes);
    expect(screen.getByRole("alert")).toHaveTextContent("학생 명단");
    expect(screen.getByRole("alert")).not.toHaveTextContent("내부 오류 문구");
    expect(screen.getAllByText("번호 없는 학생")).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "010-2222-2222" })).toHaveLength(2);
    expect(screen.getAllByText("연락처 확인 못 함")).toHaveLength(2);
    expect(screen.queryByText("연락처 없음")).not.toBeInTheDocument();
  });

  it("명단을 벗어나면 구독을 끊고 명단 오류를 다른 구역에 남기지 않는다", () => {
    const view = render(<TrainingTermWorkspace semesterId="2026-2" section="roster" />);
    reject(mocks.classes);
    view.rerender(<TrainingTermWorkspace semesterId="2026-2" section="attendance" />);
    expect(mocks.stopped).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("합성 출석부")).toBeInTheDocument();
  });

  it("개인정보 권한이 없으면 명단에서도 세 경로를 읽지 않고 연락처 칸을 만들지 않는다", () => {
    mocks.auth.roles = { semester: "staff", retreat: "none" };
    render(<TrainingTermWorkspace semesterId="2026-2" section="roster" />);
    expect(screen.getAllByText("가상 학생")).toHaveLength(2);
    rosterSources.forEach((source) => expect(source).not.toHaveBeenCalled());
    expect(screen.queryByText("연락처")).not.toBeInTheDocument();
    expect(screen.queryByText("불러오는 중")).not.toBeInTheDocument();
  });
});
