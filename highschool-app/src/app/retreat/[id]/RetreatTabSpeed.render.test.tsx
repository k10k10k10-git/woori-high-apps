/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  /** 실제로 요청된 탭 파일 이름. */
  requested: [] as string[],
  mounts: [] as string[],
  unmounts: [] as string[],
  idle: new Map<number, () => void>(),
  dialog: false, closeDialog: vi.fn(),
  subscribe: vi.fn(), subscribeSheetId: vi.fn(), subscribeSheets: vi.fn(),
  router: { push: vi.fn(), prefetch: vi.fn() }, user: { uid: "admin" }, query: "",
  roles: { semester: "superAdmin", retreat: "superAdmin" },
  pin: { lock: null as object | null | undefined, unlocked: true, lockError: null as string | null, markUnlocked: () => {}, retryLock: () => {} },
}));

vi.mock("next/navigation", () => ({ useRouter: () => mocks.router, useParams: () => ({ id: "fixture" }), useSearchParams: () => new URLSearchParams(mocks.query) }));
// 화면에 그리는 쪽(dynamic)은 이름만 남긴다 — 그래야 아래 요청 기록이 미리 받기만 센다.
vi.mock("next/dynamic", async () => {
  const { createElement, useEffect } = await import("react");
  return { default: (load: () => unknown) => {
    const name = String(load).match(/(\w+)\.tsx/)![1];
    return function FakeTab() {
      useEffect(() => { mocks.mounts.push(name); return () => { mocks.unmounts.push(name); }; }, []);
      return createElement("input", { "aria-label": name });
    };
  } };
});
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: mocks.user, loading: false, roleError: false, retryRoles: vi.fn(), roles: mocks.roles }) }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: vi.fn() }) }));
vi.mock("@/features/portal/useRetreatPinGate", () => ({ useRetreatPinGate: () => mocks.pin }));
vi.mock("./field/RetreatPinGate", () => ({ default: () => <h1>PIN 입력</h1> }));
vi.mock("@/lib/db", () => ({
  subscribeToRetreat: mocks.subscribe, subscribeToApplicationResponseSheetId: mocks.subscribeSheetId,
  subscribeToApplicationResponseSheets: mocks.subscribeSheets, saveRetreatResponseSheet: vi.fn(),
}));
vi.mock("@/lib/retreatWorkspaceCache", () => ({ getRetreatWorkspaceSnapshot: () => null, mergeRetreatWorkspaceSnapshot: vi.fn() }));
vi.mock("./RetreatPrepSummary", () => ({ default: () => null }));
const TAB_FILES = [
  "GroupsTab", "RoomsTab", "ClassRosterTab", "TeachersTab", "NotesTab", "CarpoolTab", "PartialAttendanceTab", "InsuranceTab",
  "CancellationTab", "SuppliesTab", "OnSiteRegistrationTab", "UnmatchedPaymentsTab", "TshirtTab", "MedicalLogTab", "MealCountTab",
  "AdminSuppliesTab", "RetreatApplicationBuilder",
];

async function participantsTab() {
  const { useEffect } = await import("react");
  const { default: OverlayShell } = await import("@/components/OverlayShell");
  return { default: function FakeParticipants() {
    useEffect(() => { mocks.mounts.push("ParticipantsTab"); return () => { mocks.unmounts.push("ParticipantsTab"); }; }, []);
    return <><input aria-label="ParticipantsTab" />{mocks.dialog && <OverlayShell label="명단 창" onClose={mocks.closeDialog}><button>창 단추</button></OverlayShell>}</>;
  } };
}

let idleId = 0;
const settle = () => act(async () => { await vi.dynamicImportSettled(); await new Promise(resolve => setTimeout(resolve, 20)); });
/** 대기 중인 한가할 때 일(next/link 것도 섞여 있다)을 바닥날 때까지 돌린다. */
async function drainIdle() {
  while (mocks.idle.size) {
    const [id, run] = mocks.idle.entries().next().value!;
    mocks.idle.delete(id);
    act(run);
    await settle();
  }
}
/** 가져온 모듈은 한 번만 실행되므로 시험마다 가짜 탭을 다시 등록하고 화면을 새로 불러온다. */
async function open() {
  const { default: RetreatPageClient } = await import("./RetreatPageClient");
  const view = render(<RetreatPageClient />);
  act(() => mocks.subscribe.mock.calls[0][1]({ id: "fixture", name: "가상 수련회", year: 2026 }));
  const rerender = () => view.rerender(<RetreatPageClient />);
  const go = (query: string) => { mocks.query = query; rerender(); };
  return { go, rerender };
}

// 첫 불러오기는 변환까지 해서 느리다. 시험 제한 시간 밖에서 한 번 해 둔다.
beforeAll(async () => { await import("./RetreatPageClient"); }, 60_000);
beforeEach(() => {
  vi.resetModules();
  for (const name of TAB_FILES) vi.doMock(`./${name}`, () => { mocks.requested.push(name); return { default: () => null }; });
  vi.clearAllMocks();
  vi.doMock("./ParticipantsTab", participantsTab);
  mocks.requested.length = mocks.mounts.length = mocks.unmounts.length = 0;
  mocks.idle.clear();
  mocks.query = "";
  mocks.dialog = false;
  mocks.roles = { semester: "superAdmin", retreat: "superAdmin" };
  mocks.pin = { ...mocks.pin, lock: null, unlocked: true, lockError: null };
  for (const subscribe of [mocks.subscribe, mocks.subscribeSheetId, mocks.subscribeSheets]) subscribe.mockReturnValue(() => {});
  vi.stubGlobal("requestIdleCallback", (run: () => void) => { mocks.idle.set(++idleId, run); return idleId; });
  vi.stubGlobal("cancelIdleCallback", (id: number) => { mocks.idle.delete(id); });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([
  ["반별 명단", "pointerEnter", "ClassRosterTab"],
  ["입금 대조", "focus", "UnmatchedPaymentsTab"],
  ["취소·환불", "touchStart", "CancellationTab"],
  ["편성", "pointerEnter", "GroupsTab"],
  ["이동·참석", "pointerEnter", "PartialAttendanceTab"],
  ["물품·비용", "pointerEnter", "InsuranceTab"],
  ["현장", "pointerEnter", "OnSiteRegistrationTab"],
  ["신청서", "pointerEnter", "RetreatApplicationBuilder"],
] as const)("%s 탭은 누르기 전(%s)에 그 탭 코드만 받는다", async (name, event, file) => {
  await open();
  expect(mocks.requested).toEqual([]);
  fireEvent[event](screen.getByRole("tab", { name }));
  await settle();
  expect(mocks.requested).toEqual([file]);
  expect(mocks.mounts).toEqual(["ParticipantsTab"]);
});

it("한가할 때는 지금 보이는 그룹의 탭만 받고 그룹을 바꾸면 그 그룹을 받는다", async () => {
  await open();
  await drainIdle();
  expect(mocks.requested).toEqual(["ClassRosterTab", "UnmatchedPaymentsTab", "CancellationTab"]);
  mocks.requested.length = 0;
  fireEvent.click(screen.getByRole("tab", { name: "편성" }));
  await drainIdle();
  expect(mocks.requested).toEqual(["GroupsTab", "RoomsTab", "TeachersTab"]);
});

it("권한이 없는 탭의 코드는 가리키거나 한가할 때도 받지 않는다", async () => {
  mocks.roles = { semester: "none", retreat: "iguardTeam" };
  await open();
  for (const name of ["입금 대조 · 권한 필요", "취소·환불 · 권한 필요", "물품·비용", "신청서 · 권한 필요"]) {
    const tab = screen.getByRole("tab", { name });
    fireEvent.pointerEnter(tab);
    fireEvent.focus(tab);
    fireEvent.touchStart(tab);
  }
  await drainIdle();
  expect(mocks.requested).toEqual(["ClassRosterTab"]);
});

it("잠금을 풀기 전에는 탭 코드를 미리 받지 않는다", async () => {
  mocks.pin = { ...mocks.pin, lock: {}, unlocked: false };
  await open();
  expect(screen.getByRole("heading", { name: "PIN 입력" })).toBeInTheDocument();
  await drainIdle();
  expect(mocks.requested).toEqual([]);
});

it("신청서를 열었다 닫아도 열었던 탭을 다시 만들지 않고 입력하던 글을 지킨다", async () => {
  const { go } = await open();
  fireEvent.click(screen.getByRole("tab", { name: "편성" }));
  fireEvent.change(screen.getByRole("textbox", { name: "GroupsTab" }), { target: { value: "쓰던 글" } });
  expect(mocks.mounts).toEqual(["ParticipantsTab", "GroupsTab"]);

  go("section=application");
  expect(screen.getByRole("tabpanel", { name: "신청서" })).toBeInTheDocument();
  go("");
  expect(screen.getByRole("textbox", { name: "GroupsTab" })).toHaveValue("쓰던 글");
  expect(mocks.mounts.filter(name => name !== "RetreatApplicationBuilder")).toEqual(["ParticipantsTab", "GroupsTab"]);
  expect(mocks.unmounts).toEqual(["RetreatApplicationBuilder"]);
  for (const subscribe of [mocks.subscribe, mocks.subscribeSheetId, mocks.subscribeSheets]) expect(subscribe).toHaveBeenCalledOnce();
});

it("신청서를 보는 동안 숨긴 탭에는 초점·화면 읽기가 닿지 않는다", async () => {
  const { go } = await open();
  go("section=application");
  const hidden = screen.getByLabelText("ParticipantsTab");
  expect(hidden).not.toBeVisible();
  expect(hidden.closest("main")).toHaveAttribute("hidden");
  expect(screen.queryByRole("textbox", { name: "ParticipantsTab" })).not.toBeInTheDocument();
  expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
  expect(screen.getByRole("textbox", { name: "RetreatApplicationBuilder" })).toBeVisible();
});

it("창을 연 채 신청서로 넘어가면 창도 숨고 키를 가로채지 않으며, 돌아오면 다시 보인다", async () => {
  mocks.dialog = true;
  const { go } = await open();
  expect(screen.getByRole("dialog", { name: "명단 창" })).toBeInTheDocument();
  go("section=application");
  expect(screen.queryByRole("dialog", { name: "명단 창" })).not.toBeInTheDocument();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(mocks.closeDialog).not.toHaveBeenCalled();
  go("");
  expect(screen.getByRole("dialog", { name: "명단 창" })).toHaveFocus();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(mocks.closeDialog).toHaveBeenCalledOnce();
});

it("신청서 주소로 바로 들어오면 명단·응답 시트를 읽지 않고, 명단으로 가면 그때 연다", async () => {
  mocks.query = "section=application";
  const { go } = await open();
  expect(mocks.mounts).toEqual(["RetreatApplicationBuilder"]);
  expect(mocks.subscribeSheets).not.toHaveBeenCalled();
  go("");
  expect(mocks.mounts).toEqual(["RetreatApplicationBuilder", "ParticipantsTab"]);
  expect(mocks.subscribeSheets).toHaveBeenCalledOnce();
});

it.each([
  ["PIN이 걸리면", () => { mocks.pin = { ...mocks.pin, lock: {}, unlocked: false }; }, "PIN 입력"],
  ["권한이 사라지면", () => { mocks.roles = { semester: "none", retreat: "none" }; }, "수련회 행정 접근 권한이 필요합니다."],
])("%s 숨겨 둔 탭도 즉시 내린다", async (_, change, heading) => {
  const { go, rerender } = await open();
  go("section=application");
  expect(mocks.unmounts).toEqual([]);
  change();
  rerender();
  expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
  expect(screen.queryByLabelText("ParticipantsTab")).not.toBeInTheDocument();
  expect(mocks.unmounts.sort()).toEqual(["ParticipantsTab", "RetreatApplicationBuilder"]);
});

it("주소를 여는 동안의 로딩은 수련회 정보를 기다리는 첫 화면과 같은 틀이다", async () => {
  const { default: Loading } = await import("@/app/events/[id]/administration/loading");
  const { container, unmount } = render(<Loading />);
  const loading = container.innerHTML;
  expect(screen.getByRole("status")).toHaveTextContent("수련회 행정 화면을 불러오는 중입니다.");
  expect(mocks.subscribe).not.toHaveBeenCalled();
  unmount();
  const { default: RetreatPageClient } = await import("./RetreatPageClient");
  expect(render(<RetreatPageClient />).container.innerHTML).toBe(loading);
});
