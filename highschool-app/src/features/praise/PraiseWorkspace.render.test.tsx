/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ list: vi.fn(), references: vi.fn(), create: vi.fn(), data: vi.fn(), execute: vi.fn(), refresh: vi.fn(), png: vi.fn(), pdf: vi.fn(), accounts: vi.fn(), sharedReferences: vi.fn(), roster: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { uid: "praise-user", email: "praise@example.test" }, loading: false, roleError: false }) }));
vi.mock("./api", () => ({ listPraiseCreateReferences: mocks.references, listPraiseWorkspaces: mocks.list, createPraiseWorkspace: mocks.create, praiseOperationId: () => "operation-test", listPraiseAccounts: mocks.accounts, listPraiseReferences: mocks.sharedReferences, listPraiseRoster: mocks.roster }));
vi.mock("./usePraiseData", () => ({ usePraiseData: mocks.data }));
vi.mock("./components/stageExport", () => ({ exportStagePNG: mocks.png, printStagePDF: mocks.pdf }));
vi.mock("@/lib/firebase", () => ({ auth: { currentUser: { uid: "praise-user" } }, db: {} }));
import PraiseWorkspace from "./PraiseWorkspace";
import { praiseFixture } from "./components/praiseTestFixtures";
import type { PraiseStageVersion, PraiseView } from "./types";
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); window.history.replaceState(null, "", "/sunday-ministry/praise"); mocks.references.mockResolvedValue({ semesters: [] }); mocks.accounts.mockResolvedValue({ accounts: [] }); mocks.sharedReferences.mockResolvedValue({ semesters: [] }); mocks.roster.mockResolvedValue({ people: [], semesterHref: null }); const view = praiseFixture(); mocks.list.mockResolvedValue({ workspaces: [view.meta], canCreate: true }); mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" }); });
afterEach(cleanup);
describe("지난번 운영 기간 먼저 열기", () => {
  const remembered = () => JSON.parse(localStorage.getItem("woori-high-known:praise")!).ids;
  it("목록을 기다리지 않고 지난번 기간을 열고, 목록의 기본값이 다르면 바로잡는다", async () => {
    localStorage.setItem("woori-high-known:praise", JSON.stringify({ uid: "praise-user", ids: ["old-workspace"] }));
    render(<PraiseWorkspace />);
    expect(mocks.data).toHaveBeenCalledWith("old-workspace", expect.anything());
    const current = praiseFixture().meta.id;
    await waitFor(() => expect(mocks.data.mock.calls.at(-1)?.[0]).toBe(current));
    expect(remembered()).toEqual([current]);
  });
  it("열 기간을 알면 첫 화면이 오거나 실패한 뒤에 목록을 확인하고, 모르면 바로 확인한다", async () => {
    localStorage.setItem("woori-high-known:praise", JSON.stringify({ uid: "praise-user", ids: ["synthetic-workspace"] }));
    const ready = mocks.data();
    for (const answer of [ready, { ...ready, view: null, fullView: null, scopeReady: false, error: "연결 실패" }]) {
      mocks.list.mockClear();
      mocks.data.mockReturnValue({ ...ready, view: null, fullView: null, scopeReady: false });
      const { rerender } = render(<PraiseWorkspace />);
      expect(screen.getByText("모임 기록을 불러오고 있습니다…")).toBeInTheDocument();
      expect(mocks.list).not.toHaveBeenCalled();
      mocks.data.mockReturnValue(answer);
      rerender(<PraiseWorkspace embedded />);
      await waitFor(() => expect(mocks.list).toHaveBeenCalledOnce());
      cleanup();
    }
    localStorage.clear(); mocks.list.mockClear();
    render(<PraiseWorkspace />);
    expect(mocks.list).toHaveBeenCalledOnce();
  });
  it("주소로 지정한 기간이 있으면 지난번 기간을 쓰지 않고 기억도 바꾸지 않는다", async () => {
    localStorage.setItem("woori-high-known:praise", JSON.stringify({ uid: "praise-user", ids: ["old-workspace"] }));
    render(<PraiseWorkspace workspaceId="synthetic-workspace" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    expect(mocks.data.mock.calls.every(([id]) => id !== "old-workspace")).toBe(true);
    expect(remembered()).toEqual(["old-workspace"]);
  });
});
describe("찬양팀 작업공간", () => {
  it("첫 응답에 등단표가 이미 들어 있으면 기다리지 않고 보여 주고 활동 기록만 기다린다", async () => {
    const view = { ...praiseFixture(), stages: [], audit: [], partial: true as const, stagesReady: true as const };
    mocks.data.mockReturnValue({ view, fullView: null, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    render(<PraiseWorkspace />);
    expect(await screen.findByText("확정본을 기다리고 있습니다")).toBeInTheDocument();
    expect(screen.queryByText("등단표를 불러오는 중입니다…")).not.toBeInTheDocument();
    expect(screen.getByText("활동 기록을 불러오는 중입니다…")).toBeInTheDocument();
  });
  it("등단표·활동 기록을 아직 받지 않았으면 없다고 하지 않고 불러오는 중으로 보인다", async () => {
    const view = { ...praiseFixture(), stages: [], audit: [], inputRevisions: {}, partial: true as const };
    mocks.data.mockReturnValue({ view, fullView: null, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    const { rerender } = render(<PraiseWorkspace workspaceId="synthetic-workspace" />);
    expect(await screen.findByText("등단표를 불러오는 중입니다…")).toBeInTheDocument();
    expect(screen.getByText("활동 기록을 불러오는 중입니다…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "출결 이어서 입력" })).toBeEnabled();
    expect(screen.queryByText(/확정본을 기다리고|조회된 변경 기록이 없습니다/)).not.toBeInTheDocument();
    mocks.data.mockReturnValue({ view: { ...view, partial: undefined }, fullView: null, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    rerender(<PraiseWorkspace workspaceId="synthetic-workspace" embedded />);
    expect(screen.queryByText(/불러오는 중입니다/)).not.toBeInTheDocument();
    expect(screen.getByText("조회된 변경 기록이 없습니다.")).toBeInTheDocument();
  });
  describe("등단 탭은 고른 회차만 받는다", () => {
    const answer = (view: PraiseView, scopeReady = true) => mocks.data.mockReturnValue({ view, fullView: null, scopeReady, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    function stageView(): PraiseView {
      const view = praiseFixture();
      const version: PraiseStageVersion = { id: "version-1", meetingId: "meeting-1", number: 1, kind: "CONFIRMED", createdAt: 1, createdBy: "actor", inputRevision: "revision-1", worshipDate: view.meetings[0].worshipDate, config: { ...view.policy!.stage, leaderType: "STAFF", leaderId: "staff-1", staffOnly: false }, leaderName: "합성스탭가", services: [{ department: "FIRST", assignments: [] }, { department: "SECOND", assignments: [] }], candidates: [], overrides: [], warnings: [], acknowledgedWarnings: true };
      view.meetings.push({ ...view.meetings[0], id: "meeting-2", date: "2026-09-12", worshipDate: "2026-09-13", sequence: 2, title: "두 번째 모임" });
      return { ...view, scopeMeetingId: "meeting-1", stages: [version] };
    }
    const open = () => <PraiseWorkspace workspaceId="synthetic-workspace" initialTab="등단" />;
    beforeEach(() => { window.history.replaceState(null, "", "/sunday-ministry/praise?meeting=meeting-1"); });
    it("등단표가 아직 없는 첫 응답에서는 편성판 대신 불러오는 중을 보이고, 오면 저장된 등단표를 고른다", async () => {
      const view = stageView(); answer({ ...view, stages: [], inputRevisions: {}, partial: true });
      const { rerender } = render(open());
      await waitFor(() => expect(mocks.list).toHaveBeenCalled());
      expect(mocks.data).toHaveBeenLastCalledWith("synthetic-workspace", "meeting-1");
      expect(screen.getByText("등단표를 불러오는 중입니다…")).toBeInTheDocument(); expect(screen.queryByLabelText("저장된 등단표")).not.toBeInTheDocument();
      answer({ ...view, audit: [], partial: true, stagesReady: true }); rerender(open());
      expect(screen.getByLabelText("저장된 등단표")).toHaveValue("version-1"); expect(screen.queryByText("등단표를 불러오는 중입니다…")).not.toBeInTheDocument();
    });
    it("편집하던 초안은 전체 기록으로 바뀌거나 다른 탭에 다녀와도 남는다", async () => {
      const view = stageView(); answer({ ...view, partial: true, stagesReady: true });
      const { rerender } = render(open()); await waitFor(() => expect(mocks.list).toHaveBeenCalled());
      fireEvent.click(screen.getByText("등단 조건과 후보 예외"));
      fireEvent.click(screen.getByLabelText("스탭만 등단")); expect(screen.getByText("초안 저장 후 확정·내보내기 가능")).toBeInTheDocument();
      answer({ ...view }); rerender(open()); expect(screen.getByLabelText("스탭만 등단")).toBeChecked();
      answer({ ...view }, false); fireEvent.click(screen.getByRole("tab", { name: "운영 설정" }));
      expect(mocks.data).toHaveBeenLastCalledWith("synthetic-workspace", undefined);
      answer({ ...view }); fireEvent.click(screen.getByRole("tab", { name: "팀원·조" }));
      fireEvent.click(screen.getByRole("tab", { name: "등단" }));
      expect(screen.getByLabelText("스탭만 등단")).toBeChecked();
    });
    it("회차를 바꾸면 새 회차의 등단표가 올 때까지 이전 회차 기록으로 편성판을 열지 않는다", async () => {
      const view = stageView(); answer(view);
      render(open()); await waitFor(() => expect(mocks.list).toHaveBeenCalled());
      answer(view, false); fireEvent.change(screen.getByLabelText("모임 회차"), { target: { value: "meeting-2" } });
      expect(screen.queryByLabelText("저장된 등단표")).not.toBeInTheDocument(); expect(screen.getByText("선택한 기록을 불러오는 중입니다…")).toBeInTheDocument();
      answer({ ...view, scopeMeetingId: "meeting-2", stages: [{ ...view.stages[0], id: "version-9", meetingId: "meeting-2" }] });
      fireEvent.click(screen.getByRole("tab", { name: "등단" }));
      fireEvent.click(screen.getByRole("tab", { name: "이번 주" })); fireEvent.click(screen.getByRole("tab", { name: "등단" }));
      expect(screen.getByLabelText("저장된 등단표")).toHaveValue("version-9");
    });
  });
  describe("팀원·조 탭은 전체 기록을 기다리지 않는다", () => {
    const answer = (view: PraiseView, scopeReady = true) => mocks.data.mockReturnValue({ view, fullView: null, scopeReady, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    const scope = () => mocks.data.mock.calls.at(-1)?.[1];
    const go = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
    function peopleView(): PraiseView {
      const view = praiseFixture();
      view.meetings.push({ ...view.meetings[0], id: "meeting-2", date: "2026-09-12", worshipDate: "2026-09-13", sequence: 2, title: "두 번째 모임" });
      return { ...view, scopeMeetingId: "meeting-1" };
    }
    beforeEach(() => { window.history.replaceState(null, "", "/sunday-ministry/praise?meeting=meeting-1"); });
    it("첫 응답만으로 명단과 조편성을 열고, 전체 응답이 와도 찾던 이름이 남는다", async () => {
      const view = peopleView(), open = () => <PraiseWorkspace workspaceId="synthetic-workspace" initialTab="팀원·조" />;
      answer({ ...view, stages: [], audit: [], inputRevisions: {}, partial: true });
      const { rerender } = render(open()); await waitFor(() => expect(mocks.list).toHaveBeenCalled());
      expect(scope()).toBe("meeting-1");
      const panel = screen.getByRole("tabpanel", { name: "팀원·조" });
      expect(within(panel).getAllByRole("row")).toHaveLength(view.people.filter((person) => person.active).length + 1);
      fireEvent.change(within(panel).getByLabelText("팀원 이름 검색"), { target: { value: "합성" } });
      answer(view); rerender(open());
      expect(within(panel).getByLabelText("팀원 이름 검색")).toHaveValue("합성");
      fireEvent.click(within(panel).getByRole("button", { name: "조편성" }));
      expect(within(panel).getByLabelText("편성 기록")).toHaveValue(view.groups[0].id);
    });
    it("들어올 때의 조회 범위를 그대로 써서 등단·운영 설정을 오가도 새로 읽지 않는다", async () => {
      answer(peopleView()); render(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="등단" />);
      await waitFor(() => expect(mocks.list).toHaveBeenCalled());
      go("팀원·조"); expect(scope()).toBe("meeting-1");
      go("운영 설정"); expect(scope()).toBeUndefined();
      go("팀원·조"); expect(scope()).toBeUndefined();
      go("이번 주"); expect(scope()).toBe("meeting-1");
    });
    it("회차만 바꾸면 명단은 그대로 두고, 숨은 출결은 이전 회차 기록을 새 회차의 빈 출결로 보이지 않는다", async () => {
      answer(peopleView()); render(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="출결" />);
      await waitFor(() => expect(mocks.list).toHaveBeenCalled());
      go("팀원·조"); fireEvent.change(screen.getByLabelText("모임 회차"), { target: { value: "meeting-2" } });
      expect(scope()).toBe("meeting-1");
      expect(screen.getByRole("tabpanel", { name: "팀원·조" })).toBeVisible();
      expect(document.querySelector("#praise-panel-attendance")).toHaveTextContent("선택한 회차 출결을 불러오는 중입니다…");
      go("출결"); expect(scope()).toBe("meeting-2");
    });
  });
  it("작은 화면에서 기간·모임 변경을 펼칠 수 있게 한다", async () => {
    render(<PraiseWorkspace workspaceId="synthetic-workspace" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    const period = screen.getByRole("button", { name: /운영 기간.*변경/ });
    const meeting = screen.getByRole("button", { name: /모임.*변경/ });
    expect(period).toHaveAttribute("aria-expanded", "false");
    expect(meeting).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(period);
    fireEvent.click(meeting);
    expect(period).toHaveAttribute("aria-expanded", "true");
    expect(meeting).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("모임 회차")).toBeInTheDocument();
  });
  it("첫 계층은 학기·회차와 다음 업무이며 연결 통계는 설정에 둔다", async () => {
    const view = praiseFixture(); view.meta.semesterId = "2026-2"; view.meta.teamId = "praise-team";
    mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    render(<PraiseWorkspace workspaceId="synthetic-workspace" embedded />);
    expect(await screen.findByRole("heading", { level: 2, name: "찬양팀" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "이번 모임 할 일" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "출결 이어서 입력" })).toBeInTheDocument();
    expect(screen.getByLabelText("모임 회차")).toHaveValue("meeting-1");
    expect(screen.queryByText("통합 명단 연결")).not.toBeInTheDocument();
    const link = new URL(screen.getByRole("link", { name: "학기 찬양팀 명단" }).getAttribute("href")!, "https://test.invalid");
    expect(link.searchParams.get("team")).toBe("praise-team");
    expect(link.searchParams.get("praiseMeeting")).toBe("meeting-1");
    fireEvent.click(screen.getByRole("button", { name: "편성 확인" }));
    expect(screen.getByRole("button", { name: "조편성" })).toHaveAttribute("aria-pressed", "true");
    expect(new URLSearchParams(window.location.search).get("section")).toBe("groups");
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  for (const mode of ["shadow", "archived"] as const) it(`${mode}에서도 등단 버전·예배부·내보내기는 열고 생성·편집은 잠근다`, async () => {
    const view = praiseFixture(); if (mode === "shadow") view.meta.mode = "shadow"; else view.meta.status = "archived";
    const version: PraiseStageVersion = { id: "version-1", meetingId: "meeting-1", number: 1, kind: "CONFIRMED", createdAt: 1, createdBy: "actor", inputRevision: "revision-1", worshipDate: view.meetings[0].worshipDate, config: { ...view.policy!.stage, leaderType: "STAFF", leaderId: "staff-1", staffOnly: false }, leaderName: "합성스탭가", services: [{ department: "FIRST", assignments: [] }, { department: "SECOND", assignments: [] }], candidates: [], overrides: [], warnings: [], acknowledgedWarnings: true };
    view.stages = [version, { ...version, id: "version-2", number: 2, createdAt: 2 }];
    mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    render(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="등단" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    const select = screen.getByLabelText("저장된 등단표"); expect(select).not.toBeDisabled();
    fireEvent.change(select, { target: { value: "version-1" } }); expect(select).toHaveValue("version-1");
    fireEvent.click(screen.getByRole("button", { name: "2부 예배" }));
    expect(screen.getByRole("button", { name: "2부 예배" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "PNG 저장" })).not.toBeDisabled(); expect(screen.getByRole("button", { name: "인쇄 · PDF" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "PNG 저장" }));
    await waitFor(() => expect(mocks.png).toHaveBeenCalledWith(expect.objectContaining({ id: "version-1" })));
    mocks.pdf.mockReturnValue(true); fireEvent.click(screen.getByRole("button", { name: "인쇄 · PDF" }));
    await waitFor(() => expect(mocks.pdf).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "최신본 불러오기" })); expect(select).toHaveValue("version-2");
    expect(screen.queryByRole("button", { name: "현재 조건으로 자동 편성" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "등단표 확정" })).not.toBeInTheDocument();
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("shadow에서 기존 팀원 정보만 대조하고 조·출결 기록은 계속 잠근다", async () => {
    const view = praiseFixture(); view.meta.mode = "shadow";
    vi.spyOn(window, "confirm").mockReturnValue(true);
    view.groups.push({ ...structuredClone(view.groups[0]), id: "groups-2", number: 2 });
    view.meetings.push({ ...view.meetings[0], id: "meeting-2", date: "2026-09-12", worshipDate: "2026-09-13", sequence: 2, title: "두 번째 모임" });
    mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    render(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="팀원·조" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "팀원 등록" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "합성학생가" }));
    expect(await screen.findByRole("heading", { name: "합성학생가 수정" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("파트", { exact: true }), { target: { value: "SESSION" } });
    fireEvent.click(screen.getByRole("button", { name: "팀원 저장" }));
    await waitFor(() => expect(mocks.execute).toHaveBeenCalledWith(expect.objectContaining({ type: "person.reconcile", person: expect.objectContaining({ id: "student-1", team: "SESSION" }) })));
    expect(screen.getByRole("button", { name: "닫기" })).not.toBeDisabled(); fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    fireEvent.click(screen.getByRole("button", { name: "조편성" }));
    const groups = screen.getByLabelText("편성 기록"); expect(groups).not.toBeDisabled();
    fireEvent.change(groups, { target: { value: "groups-1" } }); expect(groups).toHaveValue("groups-1");
    expect(screen.getByRole("button", { name: "자동 조편성 생성" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "조편성 확정" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "최신 편성 불러오기" })); expect(groups).toHaveValue("groups-2");
    fireEvent.click(screen.getByRole("tab", { name: "출결" }));
    fireEvent.click(screen.getByRole("button", { name: "학기 전체 표" }));
    const meeting = screen.getByRole("button", { name: "2026-09-12 두 번째 모임 모임별 입력 열기" }); expect(meeting).not.toBeDisabled();
    fireEvent.click(meeting); expect(screen.getByLabelText("모임 회차")).toHaveValue("meeting-2");
    expect(screen.getAllByRole("button", { name: "출석" }).every((button) => button.hasAttribute("disabled"))).toBe(true);
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  }, 10_000);
  it("관리자 다섯 탭과 한국어 초기탭을 연결하고 조회로 저장하지 않는다", async () => {
    render(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="출결" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    expect(screen.getAllByRole("tab")).toHaveLength(5);
    expect(screen.getByRole("tab", { name: "출결" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "모임 출결" })).toBeInTheDocument();
    expect(mocks.execute).not.toHaveBeenCalled(); expect(mocks.create).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("tab", { name: "출결" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "등단" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "등단" })).toHaveAttribute("aria-selected", "true");
  });
  it("출결의 정보 수정에서 해당 팀원 편집기로 이동하고 닫으면 사람 식별자를 주소에서 지운다", async () => {
    render(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="출결" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "합성학생가 세부 정보 수정" }));
    expect(screen.getByRole("tab", { name: "팀원·조" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("heading", { name: "합성학생가 수정" })).toHaveFocus();
    expect(new URLSearchParams(window.location.search).get("person")).toBe("student-1");
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("form", { name: "찬양팀 팀원 편집" })).not.toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).has("person")).toBe(false);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("학기 참조와 실제 회차·학생 연결 진행률을 구분해 표시한다", async () => {
    const view = praiseFixture();
    view.meta.semesterId = "2026-2";
    view.meta.teamId = "praise-team";
    view.meta.mode = "shadow";
    view.meta.importBlockers = ["shared_attendance_cutover_pending"];
    view.meetings[0].linkedSessionId = "session-1";
    view.people[0].rosterLink = { applicationKey: "student-application", studentId: "student-source" };
    mocks.list.mockResolvedValue({ workspaces: [view.meta], canCreate: true });
    mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    render(<PraiseWorkspace workspaceId="synthetic-workspace" />);
    fireEvent.click(screen.getByRole("tab", { name: "운영 설정" }));
    const connection = screen.getByRole("region", { name: "명단과 운영 연결" });
    expect(within(connection).getByText("1 / 1회 연결")).toBeInTheDocument();
    expect(within(connection).getByText("1 / 4명 연결")).toBeInTheDocument();
    expect(within(connection).getByText("0 / 2명 연결")).toBeInTheDocument();
  });
  it("멤버도 다섯 탭을 보며 관리자 query는 선택을 유지한 채 권한 안내를 표시한다", () => {
    const view = praiseFixture(); view.permissions = { read: true, manage: false, stageEdit: false, attendanceAll: false, role: "member", staffId: "staff-1" };
    mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    render(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="praiseSettings" />);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["이번 주", "출결", "등단", "팀원·조 · 권한 필요", "운영 설정 · 권한 필요"]);
    expect(screen.queryByRole("button", { name: "팀원 등록" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "운영 설정 · 권한 필요" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "찬양팀 운영 설정 접근 권한이 필요합니다." })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "이번 주" }));
    expect(screen.getByRole("button", { name: "내 참석 입력" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "계정 연결 확인" })).not.toBeInTheDocument();
  });
  it.each([
    ["attendance", "출결"], ["people", "팀원·조"], ["settings", "운영 설정"],
  ])("조회자가 %s 주소를 열어도 탭 선택을 유지하고 보호된 조회·저장을 추가하지 않는다", async (tabId, label) => {
    const view = praiseFixture();
    view.permissions = { read: true, manage: false, stageEdit: false, attendanceAll: false, role: "observer", staffId: null };
    mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    window.history.replaceState(null, "", `/teams/praise/ongoing?workspace=synthetic-workspace&tab=${tabId}&meeting=meeting-1&origin=team`);
    render(<PraiseWorkspace />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalledOnce());
    expect(screen.getAllByRole("tab")).toHaveLength(5);
    expect(screen.getByRole("tab", { name: `${label} · 권한 필요` })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: `${label} · 권한 필요` })).toHaveTextContent(`찬양팀 ${label} 접근 권한이 필요합니다.`);
    expect(screen.queryByRole("heading", { name: "모임 출결" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "팀원 등록" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "계정 연결 확인" })).not.toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).get("tab")).toBe(tabId);
    fireEvent.keyDown(screen.getByRole("tab", { name: `${label} · 권한 필요` }), { key: "Home" });
    expect(screen.getByRole("tab", { name: "이번 주" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("tab", { name: "이번 주" }), { key: "End" });
    expect(screen.getByRole("tab", { name: "운영 설정 · 권한 필요" })).toHaveFocus();
    expect(screen.getByRole("heading", { name: "찬양팀 운영 설정 접근 권한이 필요합니다." })).toBeInTheDocument();
    expect(mocks.accounts).not.toHaveBeenCalled();
    expect(mocks.sharedReferences).not.toHaveBeenCalled();
    expect(mocks.roster).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("방문했던 보호된 탭도 권한이 회수되면 즉시 닫고 현재 선택에 권한 안내를 표시한다", async () => {
    const view = praiseFixture();
    const rendered = render(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="운영 설정" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("tab", { name: "팀원·조" }));
    expect(screen.getByRole("button", { name: "팀원 등록" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "운영 설정" }));
    const next = structuredClone(view);
    next.permissions = { read: true, manage: false, stageEdit: false, attendanceAll: false, role: "observer", staffId: null };
    mocks.data.mockReturnValue({ view: next, fullView: next, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    rendered.rerender(<PraiseWorkspace workspaceId="synthetic-workspace" initialTab="운영 설정" />);
    expect(screen.getByRole("tab", { name: "운영 설정 · 권한 필요" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "찬양팀 운영 설정 접근 권한이 필요합니다." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "팀원 등록", hidden: true })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "계정 연결 확인", hidden: true })).not.toBeInTheDocument();
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("학생 연결 정보가 비공개인 비관리자에게 연결수를 0명으로 표시하지 않는다", async () => {
    const view = praiseFixture(); view.meta.semesterId = "semester-fixture"; view.meta.teamId = "praise-team";
    view.permissions = { ...view.permissions, manage: false, attendanceAll: false, role: "editor" };
    for (const person of view.people) delete person.rosterLink;
    mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
    render(<PraiseWorkspace workspaceId="synthetic-workspace" />);
    expect(await screen.findByRole("link", { name: "학기 찬양팀 명단" })).toBeInTheDocument();
    expect(screen.queryByText(/팀원 \d+\/\d+ 연결/)).not.toBeInTheDocument();
  });
  it("학기가 없을 때 준비 상태 개설과 운영 이관 안내를 제공한다", async () => {
    mocks.list.mockResolvedValue({ workspaces: [], canCreate: true });
    render(<PraiseWorkspace />);
    expect(await screen.findByRole("heading", { name: "찬양팀 운영을 시작해 주세요" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "팀 운영 개설하기" }));
    expect(screen.getByText(/기존 운영 기록은 별도 이관 절차/)).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

it("서버 연결 전에는 준비 안내와 자료실을 보여주고 개설·재시도를 숨긴다", async () => {
  mocks.list.mockRejectedValue(Object.assign(new Error("서버 구성 없음"), { code: "server_not_configured" }));
  render(<PraiseWorkspace workspaceId="synthetic-workspace" />);
  expect(await screen.findByRole("heading", { name: "찬양팀 운영 연결 준비 중" })).toBeInTheDocument();
  expect(screen.getByText(/이전 사이트에 중복 입력하지 말고/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "다시 불러오기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  expect(mocks.create).not.toHaveBeenCalled();
});
it("개설 응답을 기다리는 동안 기간·이름·닫기를 잠근다", async () => {
  let resolve!: (value: { workspaceId: string }) => void;
  mocks.list.mockResolvedValue({ workspaces: [], canCreate: true });
  mocks.create.mockImplementation(() => new Promise((done) => { resolve = done; }));
  render(<PraiseWorkspace />);
  fireEvent.click(await screen.findByRole("button", { name: "팀 운영 개설하기" }));
  fireEvent.change(screen.getByLabelText("운영 기준"), { target: { value: "independent" } });
  fireEvent.change(screen.getByLabelText("운영 이름"), { target: { value: "새 학기" } });
  fireEvent.change(screen.getByLabelText("시작일"), { target: { value: "2026-09-01" } });
  fireEvent.change(screen.getByLabelText("종료일"), { target: { value: "2026-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "준비 상태로 개설" }));
  expect(screen.getByLabelText("운영 이름")).toBeDisabled();
  expect(screen.getByLabelText("시작일")).toBeDisabled();
  expect(screen.getByLabelText("종료일")).toBeDisabled();
  expect(screen.getByRole("button", { name: "개설 닫기" })).toBeDisabled();
  await act(async () => resolve({ workspaceId: "synthetic-workspace" }));
});

it("개설은 공통 학기·팀을 먼저 요구하고 선택한 연결을 함께 저장한다", async () => {
  mocks.list.mockResolvedValue({ workspaces: [], canCreate: true });
  mocks.references.mockResolvedValue({ semesters: [{ id: "semester-fixture", title: "합성 학기", startDate: "2026-09-01", endDate: "2026-12-31", teams: [{ id: "praise-team", name: "합성 찬양팀" }] }] });
  mocks.create.mockResolvedValue({ workspaceId: "created-workspace" });
  render(<PraiseWorkspace />);
  fireEvent.click(await screen.findByRole("button", { name: "팀 운영 개설하기" }));
  expect(screen.getByLabelText("운영 기준")).toHaveValue("semester");
  expect(screen.getByRole("button", { name: "준비 상태로 개설" })).toBeDisabled();
  await waitFor(() => expect(screen.getByLabelText("공통 학기")).not.toBeDisabled());
  fireEvent.change(screen.getByLabelText("공통 학기"), { target: { value: "semester-fixture" } });
  expect(screen.getByLabelText("시작일")).toHaveValue("2026-09-01");
  expect(screen.getByRole("button", { name: "준비 상태로 개설" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("학기 사역팀"), { target: { value: "praise-team" } });
  fireEvent.click(screen.getByRole("button", { name: "준비 상태로 개설" }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ semesterId: "semester-fixture", teamId: "praise-team", startDate: "2026-09-01", endDate: "2026-12-31" }), "operation-test"));
});
it("선택한 운영 기간·탭·모임을 URL에 함께 남기고 재진입 때 복원한다", async () => {
  const view = praiseFixture();
  view.meetings.push({ ...view.meetings[0], id: "meeting-2", date: "2026-09-12", worshipDate: "2026-09-13", sequence: 2, title: "다음 모임" });
  mocks.data.mockReturnValue({ view, fullView: view, scopeReady: true, execute: mocks.execute, refresh: mocks.refresh, busy: false, error: "", notice: "" });
  window.history.replaceState(null, "", "/sunday-ministry/praise?workspace=synthetic-workspace&tab=attendance&meeting=meeting-1&origin=team");
  const first = render(<PraiseWorkspace />);
  expect(screen.getByLabelText("모임 회차")).toHaveValue("meeting-1");
  fireEvent.change(screen.getByLabelText("모임 회차"), { target: { value: "meeting-2" } });
  fireEvent.click(screen.getByRole("tab", { name: "등단" }));
  const query = new URLSearchParams(window.location.search);
  expect(Object.fromEntries(query)).toEqual({ workspace: "synthetic-workspace", tab: "stage", meeting: "meeting-2", origin: "team" });
  first.unmount();
  render(<PraiseWorkspace />);
  expect(screen.getByLabelText("모임 회차")).toHaveValue("meeting-2");
  expect(screen.getByRole("tab", { name: "등단" })).toHaveAttribute("aria-selected", "true");
  expect(mocks.execute).not.toHaveBeenCalled();
});

it("조편성 바로가기 뒤 팀원 하위 메뉴를 바꾸고 다시 조편성을 열 수 있다", async () => {
  render(<PraiseWorkspace workspaceId="synthetic-workspace" />);
  fireEvent.click(screen.getByRole("button", { name: "편성 확인" }));
  expect(screen.getByRole("button", { name: "조편성" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "명단 가져오기" }));
  expect(screen.getByRole("button", { name: "명단 가져오기" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("tab", { name: "이번 주" }));
  fireEvent.click(screen.getByRole("button", { name: "편성 확인" }));
  expect(screen.getByRole("button", { name: "조편성" })).toHaveAttribute("aria-pressed", "true");
  await waitFor(() => expect(mocks.list).toHaveBeenCalled());
});

it("학기 명단에서 출결로 들어오면 해당 학기를 열고 없는 학기는 안내한다", async () => {
  window.history.replaceState(null, "", "/teams/praise/ongoing?semester=2026-2&tab=attendance");
  const view = praiseFixture();
  const current = { ...view.meta, id: "current", semesterId: "2027-1" };
  const matching = { ...view.meta, id: "matching", semesterId: "2026-2" };
  mocks.list.mockResolvedValue({ workspaces: [current, matching], canCreate: true });
  const rendered = render(<PraiseWorkspace />);
  await waitFor(() => expect(screen.getByLabelText("찬양팀 운영 기간")).toHaveValue("matching"));
  expect(mocks.data).toHaveBeenLastCalledWith("matching", "");
  expect(screen.getByRole("tab", { name: "출결" })).toHaveAttribute("aria-selected", "true");
  rendered.unmount();
  mocks.data.mockClear();
  window.history.replaceState(null, "", "/teams/praise/ongoing?semester=2025-1");
  render(<PraiseWorkspace />);
  expect(await screen.findByText("이 학기에 연결된 찬양팀 운영이 없습니다")).toBeInTheDocument();
  expect(mocks.data).not.toHaveBeenCalled();
  expect(mocks.execute).not.toHaveBeenCalled();
});
