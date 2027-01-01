/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  /** 실제로 요청된 뷰 파일 이름. */
  requested: [] as string[],
  idle: new Map<number, () => void>(),
  roles: { semester: "superAdmin", retreat: "superAdmin" },
  isMobileView: false,
  dataLoading: false,
  lock: null as null | undefined,
  query: "",
  router: { push: vi.fn(), prefetch: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => mocks.router, useParams: () => ({ id: "fixture" }), useSearchParams: () => new URLSearchParams(mocks.query) }));
// 화면에 그리는 쪽(dynamic)은 비운다 — 그래야 아래 요청 기록이 미리 받기만 센다.
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { uid: "fixture" }, loading: false, roles: mocks.roles, roleError: false, memberName: "테스트" }) }));
vi.mock("@/context/ViewModeContext", () => ({ useViewMode: () => ({ isMobileView: mocks.isMobileView }) }));
vi.mock("@/features/portal/useRetreatPinGate", () => ({ useRetreatPinGate: () => ({ lock: mocks.lock, unlocked: true, lockError: null, markUnlocked: vi.fn(), retryLock: vi.fn() }) }));
const data = vi.hoisted(() => ({
  retreat: { id: "fixture", name: "가상 수련회", year: 2026 }, retreatLoading: false, loadError: null, retryData: () => {}, connected: true,
  groups: [], rooms: [], students: {}, participants: {}, adminTeachers: [], meals: [], schedule: [], segments: [], posts: [], movements: [],
  movementRecords: [], buses: [], seating: [], todos: [], guide: [], periods: [], attendanceKeys: new Set(), attendanceInfo: {}, partial: {},
  cellColors: {}, groupStaff: {}, gbs: {}, lodgingMaps: [], programs: [],
}));
vi.mock("@/features/iguard/hooks/useRetreatData", () => ({ useRetreatData: () => ({ ...data, dataLoading: mocks.dataLoading }) }));
vi.mock("@/features/portal/RetreatAreaNav", () => ({ default: () => null }));
vi.mock("./RetreatPinGate", () => ({ default: () => null }));
vi.mock("./SearchOverlay", () => ({ default: () => null }));
vi.mock("./ExecutionViews", () => ({ CueCardView: () => null, PostBoardView: () => null }));

const VIEW_FILES = [
  "ChecklistView", "RoomsView", "LodgingMapView", "MealsView", "StaffView", "PublishedProgramsView", "ScheduleView", "ScheduleOverviewView",
  "PostsView", "MovementsView", "BusesView", "SeatingView", "LeaderCueManageView", "GroupStaffView", "GbsPlacesView", "BadgeCardsView", "InfoViews",
];
let idleId = 0;
const settle = () => act(async () => { await vi.dynamicImportSettled(); await new Promise(resolve => setTimeout(resolve, 20)); });
async function drainIdle() {
  while (mocks.idle.size) {
    const [id, run] = mocks.idle.entries().next().value!;
    mocks.idle.delete(id);
    act(run);
    await settle();
  }
}
async function open() {
  const { default: IguardClient } = await import("./IguardClient");
  return render(<IguardClient />);
}

// 첫 불러오기는 변환까지 해서 느리다. 시험 제한 시간 밖에서 한 번 해 둔다.
beforeAll(async () => { await import("./IguardClient"); }, 60_000);
beforeEach(() => {
  vi.resetModules();
  for (const name of VIEW_FILES) vi.doMock(`./${name}`, () => { mocks.requested.push(name); return { default: () => null, GuideView: () => null, TodosView: () => null }; });
  mocks.requested.length = 0;
  mocks.idle.clear();
  mocks.roles = { semester: "superAdmin", retreat: "superAdmin" };
  mocks.isMobileView = mocks.dataLoading = false;
  mocks.query = "";
  mocks.lock = null;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("requestIdleCallback", (run: () => void) => { mocks.idle.set(++idleId, run); return idleId; });
  vi.stubGlobal("cancelIdleCallback", (id: number) => { mocks.idle.delete(id); });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([
  ["조별 정보", "pointerEnter", "RoomsView"],
  ["숙소 안내", "focus", "LodgingMapView"],
  ["인원체크", "touchStart", "ChecklistView"],
  ["기획", "pointerEnter", "ScheduleOverviewView"],
  ["정보", "pointerEnter", "InfoViews"],
] as const)("%s 탭은 누르기 전(%s)에 그 뷰 코드만 받는다", async (name, event, file) => {
  await open();
  expect(mocks.requested).toEqual([]);
  fireEvent[event](screen.getByRole("tab", { name }));
  await settle();
  expect(mocks.requested).toEqual([file]);
});

it("자료를 다 읽은 뒤 한가할 때 지금 그룹의 뷰만 받는다", async () => {
  mocks.dataLoading = true;
  const { default: IguardClient } = await import("./IguardClient");
  const view = render(<IguardClient />);
  await drainIdle();
  expect(mocks.requested).toEqual([]);
  mocks.dataLoading = false;
  view.rerender(<IguardClient />);
  await drainIdle();
  expect(mocks.requested).toEqual(["RoomsView", "LodgingMapView", "ChecklistView", "PublishedProgramsView"]);
});

it("실행 역할에는 기획·정보 뷰의 코드를 가리키거나 한가할 때도 받지 않는다", async () => {
  mocks.roles = { semester: "none", retreat: "fieldStaff" };
  mocks.query = "view=schedule";
  await open();
  const groups = within(screen.getByRole("tablist", { name: "뷰 그룹" }));
  const views = within(screen.getByRole("tablist", { name: "기획 하위 탭" }));
  for (const tab of [groups.getByRole("tab", { name: /^기획/ }), groups.getByRole("tab", { name: /^정보/ }), ...views.getAllByRole("tab")]) {
    fireEvent.pointerEnter(tab);
    fireEvent.focus(tab);
    fireEvent.touchStart(tab);
  }
  await drainIdle();
  expect(mocks.requested).toEqual([]);
});

it("휴대폰의 주요 업무·정보 탭도 손을 대는 순간 받되 열 수 없는 뷰는 받지 않는다", async () => {
  mocks.roles = { semester: "none", retreat: "fieldStaff" };
  mocks.isMobileView = true;
  mocks.query = "view=rooms";
  await open();
  fireEvent.touchStart(within(screen.getByRole("tablist", { name: "수련회 현장 주요 업무" })).getByRole("tab", { name: "인원체크" }));
  const info = within(screen.getByRole("tablist", { name: "수련회 현장 정보" }));
  fireEvent.touchStart(info.getByRole("tab", { name: "프로그램" }));
  fireEvent.touchStart(info.getByRole("tab", { name: "버스 · 권한 필요" }));
  await settle();
  expect(mocks.requested).toEqual(["ChecklistView", "PublishedProgramsView"]);
});

it("주소를 여는 동안의 로딩은 잠금을 확인하는 첫 화면과 같은 틀이다", async () => {
  const { default: Loading } = await import("@/app/events/[id]/field/loading");
  const { container, unmount } = render(<Loading />);
  const loading = container.innerHTML;
  unmount();
  mocks.lock = undefined;
  const { default: FieldPage } = await import("./page");
  expect(render(<FieldPage />).container.innerHTML).toBe(loading);
});
