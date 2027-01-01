/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  mounted: [] as string[],
  subscribe: vi.fn(), router: { push: vi.fn(), prefetch: vi.fn() }, user: { uid: "admin" }, retryRoles: vi.fn(), roleError: false, roles: { semester: "superAdmin", retreat: "superAdmin" }, query: "",
  subscribeSheetId: vi.fn(), subscribeSheets: vi.fn(), saveSheet: vi.fn(), teacherProps: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router, useParams: () => ({ id: "retreat-fixture" }), useSearchParams: () => new URLSearchParams(mocks.query) }));
vi.mock("next/dynamic", () => ({ default: (load: () => unknown) => (props: unknown) => {
  const name = String(load);
  mocks.mounted.push(name);
  if (name.includes("TeachersTab")) mocks.teacherProps(props);
  return null;
} }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: mocks.user, loading: false, roleError: mocks.roleError, retryRoles: mocks.retryRoles, roles: mocks.roles }) }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: vi.fn() }) }));
vi.mock("@/features/portal/useRetreatPinGate", () => ({ useRetreatPinGate: () => ({ lock: null, unlocked: true, lockError: null, markUnlocked: vi.fn() }) }));
vi.mock("@/lib/db", () => ({
  subscribeToRetreat: mocks.subscribe,
  subscribeToApplicationResponseSheetId: mocks.subscribeSheetId,
  subscribeToApplicationResponseSheets: mocks.subscribeSheets,
  saveRetreatResponseSheet: mocks.saveSheet,
}));
vi.mock("@/lib/retreatWorkspaceCache", () => ({ getRetreatWorkspaceSnapshot: () => null, mergeRetreatWorkspaceSnapshot: vi.fn() }));
vi.mock("./RetreatPrepSummary", () => ({ default: () => null }));
vi.mock("./ParticipantsTab", () => ({ default: () => null }));

import RetreatPageClient from "./RetreatPageClient";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.mounted.length = 0;
  mocks.roles = { semester: "superAdmin", retreat: "superAdmin" };
  mocks.roleError = false;
  mocks.query = "";
  mocks.subscribe.mockReturnValue(() => {});
  mocks.subscribeSheetId.mockReturnValue(() => {});
  mocks.subscribeSheets.mockReturnValue(() => {});
  mocks.saveSheet.mockResolvedValue(undefined);
});
afterEach(cleanup);

it("같은 수련회의 사이트 응답 시트를 URL 없이 선택해 연결한다", async () => {
  const formId = "348714d2-ebfb-454c-b641-5f80ffe68fde";
  render(<RetreatPageClient />);
  act(() => {
    mocks.subscribe.mock.calls[0][1]({ id: "retreat-fixture", name: "가상 수련회", year: 2026 });
    mocks.subscribeSheetId.mock.calls[0][1](null);
    mocks.subscribeSheets.mock.calls[0][1]([{ id: formId, title: "겨울 신청서" }]);
  });
  fireEvent.click(screen.getAllByRole("button", { name: "시트 설정 열기" })[0]);
  const dialog = within(screen.getByRole("dialog", { name: "신청 응답 시트 설정" }));
  expect(dialog.getByRole("combobox", { name: "신청 응답 시트" })).toHaveValue(formId);
  expect(dialog.queryByRole("textbox", { name: "신청 응답 시트 URL" })).not.toBeInTheDocument();
  await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "저장" })); });
  expect(mocks.saveSheet).toHaveBeenCalledExactlyOnceWith("retreat-fixture", { name: "가상 수련회", sheetId: "", sheetGid: "" }, formId);
});

it("조회 실패는 기록 없음과 구별하고 같은 화면에서 재시도한다", () => {
  render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][2](new Error("network unavailable")));
  expect(screen.getByRole("heading", { name: "수련회 정보를 불러오지 못했습니다" })).toBeInTheDocument();
  expect(screen.queryByText("수련회를 찾을 수 없습니다.")).not.toBeInTheDocument();
  act(() => screen.getByRole("button", { name: "다시 시도" }).click());
  expect(mocks.subscribe).toHaveBeenCalledTimes(2);
  act(() => mocks.subscribe.mock.calls[1][1](null));
  expect(screen.getByText("수련회를 찾을 수 없습니다.")).toBeInTheDocument();
});

it("데이터 권한 거부와 화면 접근 권한 부재를 각각 안내한다", () => {
  const { rerender } = render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][2](new Error("permission_denied")));
  expect(screen.getByRole("heading", { name: "수련회 조회 권한을 확인해 주세요" })).toBeInTheDocument();
  mocks.roles = { semester: "none", retreat: "none" };
  mocks.roleError = true;
  rerender(<RetreatPageClient />);
  expect(screen.getByRole("heading", { name: "수련회 행정 권한을 확인하지 못했습니다." })).toBeInTheDocument();
  screen.getByRole("button", { name: "다시 시도" }).click();
  expect(mocks.retryRoles).toHaveBeenCalledOnce();
  mocks.roleError = false;
  rerender(<RetreatPageClient />);
  expect(screen.getByRole("heading", { name: "수련회 행정 접근 권한이 필요합니다." })).toBeInTheDocument();
});

it("조회 역할에도 민감 탭을 표시하지만 선택해도 민감 화면을 마운트하지 않는다", () => {
  mocks.roles = { semester: "none", retreat: "leader" };
  render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][1]({ id: "retreat-fixture", name: "가상 수련회", year: 2026 }));
  expect(screen.getByRole("tab", { name: "취소·환불 · 권한 필요" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "취소·환불 · 권한 필요" }));
  expect(screen.getByRole("heading", { name: "민감 행정 기록 접근 권한이 필요합니다." })).toBeInTheDocument();
  expect(mocks.mounted.some(name => /CancellationTab|InsuranceTab|MedicalLogTab|UnmatchedPaymentsTab/.test(name))).toBe(false);
});


it("행정 화면에서 해당 수련회의 업무 선택으로 돌아간다", () => {
  render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][1]({ id: "retreat-fixture", name: "가상 수련회", year: 2026 }));
  fireEvent.click(screen.getByRole("button", { name: "수련회 업무 선택으로 돌아가기" }));
  expect(mocks.router.push).toHaveBeenCalledWith("/events?retreat=retreat-fixture");
});

it("이가드팀은 신청서 탭을 볼 수 있어도 생성 화면을 열 수 없다", () => {
  mocks.query = "section=application";
  mocks.roles = { semester: "none", retreat: "iguardTeam" };
  render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][1]({ id: "retreat-fixture", name: "가상 수련회", year: 2026 }));
  expect(screen.getByRole("tab", { name: "신청서 · 권한 필요", selected: true })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "신청서 관리 접근 권한이 필요합니다." })).toBeInTheDocument();
  expect(mocks.mounted.some(name => name.includes("RetreatApplicationBuilder"))).toBe(false);
});

it.each(["adminTeam", "leader"])("교사 응답 연동을 기존 비공개 응답 권한 안에서만 연다 (%s)", role => {
  mocks.roles = { semester: "none", retreat: role };
  render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][1]({ id: "retreat-fixture", name: "가상 수련회", year: 2027 }));
  fireEvent.click(screen.getByRole("tab", { name: "편성" }));
  fireEvent.click(screen.getByRole("tab", { name: "교사 참석" }));
  expect(!!mocks.teacherProps.mock.lastCall?.[0]?.responseLink).toBe(role === "adminTeam");
  mocks.mounted.length = 0;
  fireEvent.click(screen.getByRole("tab", { name: "이동·참석" }));
  fireEvent.click(screen.getByRole("tab", { name: "카풀·자차" }));
  expect(mocks.mounted.some(name => name.includes("TeacherResponseLink"))).toBe(role === "adminTeam");
});

it("행정 그룹을 가로 탭에 모두 표시하고 물품·비용과 현장을 바로 연다", () => {
  render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][1]({ id: "retreat-fixture", name: "가상 수련회", year: 2026 }));
  const groups = within(screen.getByRole("tablist", { name: "탭 그룹" }));
  const tabs = within(screen.getByRole("tablist", { name: "세부 탭" }));
  expect(groups.getAllByRole("tab").map(button => button.textContent))
    .toEqual(["신청서", "명단", "편성", "이동·참석", "물품·비용", "현장"]);
  expect(groups.queryByText("더보기")).not.toBeInTheDocument();

  fireEvent.click(groups.getByRole("tab", { name: "물품·비용" }));
  expect(groups.getByRole("tab", { name: "물품·비용", selected: true })).toBeInTheDocument();
  expect(tabs.getByRole("tab", { name: "여행자 보험", selected: true })).toBeInTheDocument();

  fireEvent.click(groups.getByRole("tab", { name: "현장" }));
  expect(groups.getByRole("tab", { name: "현장", selected: true })).toBeInTheDocument();
  expect(tabs.getByRole("tab", { name: "현장 등록", selected: true })).toBeInTheDocument();
});

it("신청서 탭을 열어도 명단과 같은 줄에 남고 명단으로 돌아갈 수 있다", () => {
  const { rerender } = render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][1]({ id: "retreat-fixture", name: "가상 수련회", year: 2026 }));
  fireEvent.click(screen.getByRole("tab", { name: "신청서" }));
  expect(mocks.router.push).toHaveBeenLastCalledWith("/events/retreat-fixture/administration?section=application");

  mocks.query = "section=application";
  rerender(<RetreatPageClient />);
  expect(screen.getByRole("tab", { name: "신청서", selected: true })).toBeInTheDocument();
  expect(screen.getByRole("tabpanel", { name: "신청서" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "행정" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(screen.getByRole("tab", { name: "명단" }));
  expect(mocks.router.push).toHaveBeenLastCalledWith("/events/retreat-fixture/administration");
});
