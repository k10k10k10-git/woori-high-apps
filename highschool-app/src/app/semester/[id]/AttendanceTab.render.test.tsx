/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Application, SessionAttendance } from "@/features/semester/types";
const mock = vi.hoisted(() => ({ mobile: true, save: vi.fn().mockResolvedValue(undefined), clear: vi.fn().mockResolvedValue(undefined), subscribe: vi.fn(), all: vi.fn(), completion: vi.fn(), listener: null as null | ((value: SessionAttendance) => void) }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { uid: "synthetic-admin" } }) }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: vi.fn() }) }));
vi.mock("@/context/ViewModeContext", () => ({ useViewMode: () => ({ isMobileView: mock.mobile }) }));
vi.mock("@/features/semester/db", () => ({
  describeApplicant: () => "1부 · 1학년", setAttendance: mock.save, clearAttendance: mock.clear, updateCompletionEntry: vi.fn(),
  subscribeSessionAttendance: mock.subscribe,
  subscribeAllAttendance: mock.all, subscribeCompletion: mock.completion,
}));
import AttendanceTab from "./AttendanceTab";
import { SemesterEditProvider } from "@/features/semester/EditContext";
beforeEach(() => {
  mock.subscribe.mockReset().mockImplementation((_sid: string, _scope: string, _session: string, callback: (value: SessionAttendance) => void) => {
    mock.listener = callback; callback({ "app-test": { s: "지각" } }); return () => { mock.listener = null; };
  });
  mock.all.mockReset().mockImplementation(() => () => {});
  mock.completion.mockReset().mockImplementation(() => () => {});
});
afterEach(() => { cleanup(); vi.clearAllMocks(); mock.mobile = true; });

it("팀장 전체 명단은 모바일에서도 팀 이름과 수료를 보이고 사역팀 출석만 읽는다", () => {
  const member: Application = { id: "app-test", studentId: "student-test", name: "합성 학생", bu: "1부", grade: 3, class: 1, status: "배치", teamId: "team-test", createdAt: "2026-09-01" };
  const team = { id: "team-test", name: "미디어팀", order: 1, color: "bg-slate-100" };
  mock.all.mockImplementation((_sid, _scope, receive) => { receive({ meeting: { [member.id]: { s: "출석" } } }); return () => {}; });
  render(<SemesterEditProvider canEdit={false}><AttendanceTab sid="2026-2" teams={[team]} trainingClasses={[]} sessions={[{ id: "meeting", date: "2026-09-12", type: "정규" }]} applications={[member]} teamById={new Map([[team.id, team]])} meta={null} lockedScope="team" /></SemesterEditProvider>);
  expect(screen.getByRole("cell", { name: /합성 학생.*미디어팀/ })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "사역팀 수료" })).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "훈련 수료" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /합성 학생.*현재 출석/ })).toBeDisabled();
  expect(mock.all.mock.calls.map((args) => args[1])).toEqual(["team"]);
  expect(mock.save).not.toHaveBeenCalled();
});

it.each([undefined, "/operations/semesters/2026-2"])("회차가 없으면 운영 권한에 맞는 등록 경로를 안내한다 (%s)", (operationsBaseHref) => {
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[]} applications={[]} teamById={new Map()} meta={null} operationsBaseHref={operationsBaseHref} />);
  if (operationsBaseHref) expect(screen.getByRole("link", { name: "학기 운영 설정 열기" })).toHaveAttribute("href", "/operations/semesters/2026-2/settings");
  else {
    expect(screen.getByText(/담당 교역자 또는 행정팀에 이 학기의 회차 등록을 요청/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "학기 운영 설정 열기" })).not.toBeInTheDocument();
  }
  expect(screen.queryByText(/설정 탭/)).not.toBeInTheDocument();
});

it.each([undefined, "/operations/semesters/2026-2"])("명단이 없으면 현재 학기의 배치를 확인하도록 안내한다 (%s)", (operationsBaseHref) => {
  render(<SemesterEditProvider canEdit={false}><AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "meeting", date: "2026-09-12", type: "정규" }]} applications={[]} teamById={new Map()} meta={null} operationsBaseHref={operationsBaseHref} /></SemesterEditProvider>);
  if (operationsBaseHref) expect(screen.getByRole("link", { name: "학기 배치 확인하기" })).toHaveAttribute("href", "/operations/semesters/2026-2/placements");
  else {
    expect(screen.getByText(/담당 교역자 또는 행정팀에 학기 배치를 확인/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "학기 배치 확인하기" })).not.toBeInTheDocument();
  }
  expect(screen.queryByText(/배치 탭/)).not.toBeInTheDocument();
});
it("모바일 회차 입력에서 지각을 별도 집계하고 저장 요청에도 지각을 유지한다", async () => {
  const member: Application = { id: "app-test", studentId: "student-test", name: "합성 학생", bu: "1부", grade: 1, class: 1, status: "배치", teamId: "team-test", createdAt: "2026-09-01" };
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "session-test", date: "2026-09-12", type: "정규" }]} applications={[member]} teamById={new Map()} meta={null} />);
  expect(screen.getByRole("status")).toHaveTextContent("선택하면 자동 저장");
  expect(screen.getByText("지각 1")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "합성 학생 지각" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(screen.getByRole("button", { name: "합성 학생 지각" }));
  await waitFor(() => expect(mock.save).toHaveBeenCalledWith("2026-2", "team", "session-test", "app-test", "지각", "synthetic-admin", { subjectName: "합성 학생", date: "2026-09-12" }));
  expect(screen.getByRole("status")).toHaveTextContent("저장 완료");
});

it("보정 기간에는 출석 입력과 삭제마다 최신 학기 확인을 거친다", async () => {
  const member: Application = { id: "app-test", studentId: "student-test", name: "합성 학생", bu: "1부", grade: 1, class: 1, status: "배치", teamId: "team-test", createdAt: "2026-09-01" };
  const verify = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<SemesterEditProvider canEdit={false}><AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "session-test", date: "2026-09-12", type: "정규" }]} applications={[member]} teamById={new Map()} meta={null} canEditAttendance beforeAttendanceChange={verify} /></SemesterEditProvider>);
  const mark = screen.getByRole("button", { name: "합성 학생 출석" });
  await act(async () => { fireEvent.click(mark); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "합성 학생 기록 지우기" })); });
  expect(mock.save).not.toHaveBeenCalled();
  expect(mock.clear).not.toHaveBeenCalled();
  fireEvent.click(mark);
  await waitFor(() => expect(mock.save).toHaveBeenCalledOnce());
  expect(verify).toHaveBeenCalledTimes(3);
});

it("PC 표 보기에서도 입력 전에 자동 저장 방식을 표시한다", () => {
  mock.mobile = false;
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "session-test", date: "2026-09-12", type: "정규" }]} applications={[]} teamById={new Map()} meta={null} />);
  expect(screen.getByRole("tab", { name: "표로 보기" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("status")).toHaveTextContent("선택하면 자동 저장");
});

it("주차를 바꾸면 이전 주차의 저장 완료를 현재 주차 상태로 표시하지 않는다", async () => {
  const member: Application = { id: "app-test", studentId: "student-test", name: "합성 학생", bu: "1부", grade: 1, class: 1, status: "배치", teamId: "team-test", createdAt: "2026-09-01" };
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "first", date: "2026-09-12", type: "정규" }, { id: "second", date: "2026-09-19", type: "정규" }]} applications={[member]} teamById={new Map()} meta={null} />);
  fireEvent.change(screen.getByRole("combobox", { name: "주차 선택" }), { target: { value: "first" } });
  fireEvent.click(screen.getByRole("button", { name: "합성 학생 지각" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("저장 완료"));
  fireEvent.change(screen.getByRole("combobox", { name: "주차 선택" }), { target: { value: "second" } });
  expect(screen.getByRole("status")).toHaveTextContent("선택하면 자동 저장");
});

it("출석 조회 실패를 한국어로 안내하고 같은 주차에서 재구독한다", () => {
  let fail!: (error: Error) => void;
  mock.subscribe.mockImplementationOnce((_sid, _scope, _session, receive, onError) => {
    receive({ "app-test": { s: "지각" } }); fail = onError; return () => {};
  });
  const member = { id: "app-test", studentId: "s", name: "합성 학생", bu: "1부", grade: 1, class: 1, status: "배치", teamId: "team-test", createdAt: "2026-09-01" } as Application;
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "meeting", date: "2026-09-12", type: "정규" }]} applications={[member]} teamById={new Map()} meta={null} />);
  act(() => fail(new Error("PERMISSION_DENIED/secret-path")));
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeDisabled();
  expect(screen.getByText("지각 1")).toBeInTheDocument();
  expect(screen.queryByText(/PERMISSION_DENIED/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(mock.subscribe).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("combobox", { name: "주차 선택" })).toHaveValue("meeting");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeEnabled();
});

it("표 보기의 다른 구독 성공이 실패한 출석 원장을 숨기지 않는다", () => {
  mock.mobile = false;
  mock.all.mockImplementationOnce((_sid, _scope, _receive, fail) => { fail(new Error("blocked")); return () => {}; })
    .mockImplementation((_sid, _scope, receive) => { receive({}); return () => {}; });
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "meeting", date: "2026-09-12", type: "정규" }]} applications={[]} teamById={new Map()} meta={null} />);
  expect(screen.getByRole("alert")).toHaveTextContent("출석 기록을 불러오지 못했습니다");
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("재시도 응답이 늦어도 현재 주차를 확인하기 전에는 입력을 열지 않는다", () => {
  let receive!: (value: SessionAttendance) => void;
  mock.subscribe.mockImplementationOnce((_sid, _scope, _session, _receive, fail) => { fail(new Error("연결 실패")); return () => {}; })
    .mockImplementationOnce((_sid, _scope, _session, next) => { receive = next; return () => {}; });
  const member = { id: "app-test", studentId: "s", name: "합성 학생", bu: "1부", grade: 1, class: 1, status: "배치", teamId: "team-test", createdAt: "2026-09-01" } as Application;
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "meeting", date: "2026-09-12", type: "정규" }]} applications={[member]} teamById={new Map()} meta={null} />);
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeDisabled();
  act(() => receive({}));
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeEnabled();
});

it("같은 주차로 왕복해도 예전 준비 상태를 재사용하지 않는다", () => {
  const receivers: Array<(value: SessionAttendance) => void> = [];
  mock.subscribe.mockImplementation((_sid, _scope, _session, receive) => {
    receivers.push(receive);
    if (receivers.length === 1) receive({});
    return () => {};
  });
  const member = { id: "app-test", studentId: "s", name: "합성 학생", bu: "1부", grade: 1, class: 1, status: "배치", teamId: "team-test", createdAt: "2026-09-01" } as Application;
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[{ id: "first", date: "2026-09-12", type: "정규" }, { id: "second", date: "2026-09-19", type: "정규" }]} applications={[member]} teamById={new Map()} meta={null} />);
  const selected = (screen.getByRole("combobox", { name: "주차 선택" }) as HTMLSelectElement).value;
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeEnabled();
  fireEvent.change(screen.getByRole("combobox", { name: "주차 선택" }), { target: { value: selected === "first" ? "second" : "first" } });
  fireEvent.change(screen.getByRole("combobox", { name: "주차 선택" }), { target: { value: selected } });
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeDisabled();
  act(() => receivers[0]({ "app-test": { s: "출석" } }));
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeDisabled();
  act(() => receivers[2]({}));
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeEnabled();
});

const gridMember = { id: "app-test", studentId: "s", name: "합성 학생", bu: "1부", grade: 1, class: 1, status: "배치", teamId: "team-test", trainingClassId: "class-test", createdAt: "2026-09-01" } as Application;
const gridSession = { id: "meeting", date: "2026-09-12", type: "정규" as const };

it("표에서 사역팀과 훈련을 오가도 다시 읽지 않고 가진 출석을 바로 보여 준다", () => {
  mock.mobile = false;
  mock.all.mockImplementation((_sid, scope, receive) => { receive({ meeting: { "app-test": { s: scope === "team" ? "출석" : "결석" } } }); return () => {}; });
  mock.completion.mockImplementation((_sid, receive) => { receive({}); return () => {}; });
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[gridSession]} applications={[gridMember]} teamById={new Map()} meta={null} />);
  expect(screen.getByRole("button", { name: /합성 학생.*현재 출석/ })).toBeEnabled();
  expect(mock.all).toHaveBeenCalledTimes(2);
  // 다시 읽는다면 응답이 늦는 상황이어야 차이가 드러난다.
  mock.all.mockImplementation(() => () => {});
  mock.completion.mockImplementation(() => () => {});
  fireEvent.click(screen.getByRole("tab", { name: /훈련 출석부/ }));
  expect(screen.getByRole("button", { name: /합성 학생.*현재 결석/ })).toBeEnabled();
  expect(screen.queryByText("출석 기록을 불러오는 중입니다…")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "사역팀 출석부" }));
  expect(screen.getByRole("button", { name: /합성 학생.*현재 출석/ })).toBeEnabled();
  expect(mock.all).toHaveBeenCalledTimes(2);
  expect(mock.completion).toHaveBeenCalledTimes(1);
});

it("표에서도 세 원장이 모두 도착하기 전에는 입력을 열지 않는다", () => {
  mock.mobile = false;
  let receiveCompletion!: (value: object) => void;
  mock.all.mockImplementation((_sid, _scope, receive) => { receive({}); return () => {}; });
  mock.completion.mockImplementation((_sid, receive) => { receiveCompletion = receive; return () => {}; });
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[gridSession]} applications={[gridMember]} teamById={new Map()} meta={null} />);
  const cell = () => screen.getByRole("button", { name: /합성 학생.*출석 상태/ });
  expect(cell()).toBeDisabled();
  fireEvent.click(screen.getByRole("tab", { name: /훈련 출석부/ }));
  expect(cell()).toBeDisabled();
  act(() => receiveCompletion({}));
  expect(cell()).toBeEnabled();
});

it("주차 보기에서 사역팀과 훈련을 바꾸면 새 원장이 도착할 때까지 저장을 잠근다", () => {
  const receivers: Array<{ scope: string; receive: (value: SessionAttendance) => void }> = [];
  mock.subscribe.mockImplementation((_sid, scope, _session, receive) => { receivers.push({ scope, receive }); return () => {}; });
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[gridSession]} applications={[gridMember]} teamById={new Map()} meta={null} />);
  const mark = () => screen.getByRole("button", { name: "합성 학생 출석" });
  act(() => receivers[0].receive({}));
  expect(mark()).toBeEnabled();
  fireEvent.click(screen.getByRole("tab", { name: /훈련 출석부/ }));
  expect(receivers.map((item) => item.scope)).toEqual(["team", "training"]);
  expect(mark()).toBeDisabled();
  act(() => receivers[0].receive({ "app-test": { s: "출석" } }));
  expect(mark()).toBeDisabled();
  act(() => receivers[1].receive({}));
  expect(mark()).toBeEnabled();
});

it("표에서 주차 보기로 옮기면 그 주차가 도착할 때까지 저장을 잠근다", () => {
  mock.mobile = false;
  mock.all.mockImplementation((_sid, _scope, receive) => { receive({}); return () => {}; });
  mock.completion.mockImplementation((_sid, receive) => { receive({}); return () => {}; });
  let receive!: (value: SessionAttendance) => void;
  mock.subscribe.mockImplementation((_sid, _scope, _session, next) => { receive = next; return () => {}; });
  render(<AttendanceTab sid="2026-2" teams={[]} trainingClasses={[]} sessions={[gridSession]} applications={[gridMember]} teamById={new Map()} meta={null} />);
  fireEvent.click(screen.getByRole("tab", { name: "주차별 체크" }));
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeDisabled();
  act(() => receive({}));
  expect(screen.getByRole("button", { name: "합성 학생 출석" })).toBeEnabled();
});
