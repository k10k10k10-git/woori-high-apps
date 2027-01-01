// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataSnapshot } from "@/lib/rtdb";

const mocks = vi.hoisted(() => ({
  onValue: vi.fn(), get: vi.fn(), fetch: vi.fn(),
  authObservers: new Set<() => void>(),
  user: { uid: "approved", getIdToken: vi.fn(async () => "test-id-token") } as { uid: string; getIdToken: () => Promise<string> } | null,
}));
vi.mock("@/lib/rtdb", () => ({ ref: (_db: unknown, path: string) => path, onValue: mocks.onValue, get: mocks.get }));
vi.mock("@/lib/firebase", () => ({ db: {}, auth: { get currentUser() { return mocks.user; } } }));
vi.mock("@/lib/supabaseAuth", () => ({
  onAuthStateChanged: (_auth: unknown, next: () => void) => { mocks.authObservers.add(next); return () => { mocks.authObservers.delete(next); }; },
}));
import { getSemesters, refreshSemesterList, subscribeSemesters } from "./semesterList";
import { termSubscriptions } from "./termSubscriptions";

const meta = { title: "2학기", createdAt: "2026-08-01", completionRule: { minRate: 0.7 } };
const dated = { ...meta, startDate: "2026-08-29", endDate: "2026-11-07" };
const paths = new Map<string, { deliver: (snap: DataSnapshot) => void; fail: (error: Error) => void; off: ReturnType<typeof vi.fn> }>();
const stops: (() => void)[] = [];
const snapshot = (value: unknown) => ({ val: () => value }) as DataSnapshot;
const deliver = (path: string, value: unknown) => paths.get(path)!.deliver(snapshot(value));
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
function subscribe(cb = vi.fn(), error = vi.fn()) { const off = subscribeSemesters(cb, error); stops.push(off); return { cb, error, off }; }

beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); paths.clear(); localStorage.clear();
  mocks.user = { uid: "approved", getIdToken: vi.fn(async () => "test-id-token") };
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ids: ["2026-2"] }) });
  mocks.onValue.mockImplementation((path: string, callback: (snap: DataSnapshot) => void, fail: (error: Error) => void) => {
    const off = vi.fn(); paths.set(path, { deliver: callback, fail, off }); return off;
  });
});
/** 로그인 계정이 확정될 때의 알림. 로그아웃은 null 이다. */
function signIn(uid: string | null) {
  mocks.user = uid ? { uid, getIdToken: async () => `${uid}-token` } : null;
  [...mocks.authObservers].forEach((notify) => notify());
}
afterEach(() => { stops.splice(0).forEach((off) => off()); signIn(null); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("지난번 번호로 먼저 읽기", () => {
  /** 이 기기에서 지난번에 받은 학기 번호. */
  const remember = (ids: string[], uid = "approved") => localStorage.setItem("woori-high-known:semesters", JSON.stringify({ uid, ids }));
  const answerIds = () => {
    let answer!: (ids: string[]) => void;
    mocks.fetch.mockImplementation(() => new Promise((resolve) => { answer = (ids) => resolve({ ok: true, json: async () => ({ ids }) }); }));
    return async (ids: string[]) => { answer(ids); await flush(); };
  };

  it("서버 답을 기다리지 않고 그리고, 답이 오면 확인된 목록으로 바로잡는다", async () => {
    remember(["2026-1", "2026-2"]);
    const answer = answerIds();
    const { cb } = subscribe();
    expect([...paths.keys()].sort()).toEqual(["semesters/2026-1/meta", "semesters/2026-2/meta"]);
    deliver("semesters/2026-1/meta", dated); deliver("semesters/2026-2/meta", dated);
    expect(cb).toHaveBeenCalledExactlyOnceWith([{ id: "2026-2", meta: dated }, { id: "2026-1", meta: dated }], true);
    await flush(); await answer(["2026-2", "2027-1"]);
    expect(paths.get("semesters/2026-1/meta")!.off).toHaveBeenCalledOnce();
    deliver("semesters/2027-1/meta", dated);
    expect(cb).toHaveBeenLastCalledWith([{ id: "2027-1", meta: dated }, { id: "2026-2", meta: dated }]);
  });

  it("목록이 그대로여도 확인됐다고 한 번 더 알린다", async () => {
    remember(["2026-2"]);
    const { cb } = subscribe();
    deliver("semesters/2026-2/meta", dated); await flush();
    expect(cb.mock.calls).toEqual([[[{ id: "2026-2", meta: dated }], true], [[{ id: "2026-2", meta: dated }]]]);
  });

  it("지난번 번호만으로 빈 목록이나 오류를 알리지 않는다", async () => {
    remember(["2026-1", "2026-2"]);
    const answer = answerIds();
    const { cb, error } = subscribe();
    paths.get("semesters/2026-1/meta")!.fail(new Error("permission_denied"));
    deliver("semesters/2026-2/meta", null); await flush();
    expect(cb).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
    await answer([]);
    expect(cb).toHaveBeenCalledExactlyOnceWith([]);
  });

  it("다른 계정의 번호는 쓰지 않고, 로그아웃하면 지운다", async () => {
    remember(["2026-1"], "someone-else");
    subscribe();
    expect(paths.size).toBe(0);
    await flush();
    expect(localStorage.getItem("woori-high-known:semesters")).toContain("2026-2");
    signIn(null);
    expect(localStorage.getItem("woori-high-known:semesters")).toBeNull();
  });

  it("권한이 거절되면 적어 둔 번호를 지운다", async () => {
    remember(["2026-2"]);
    mocks.fetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: "x" }) });
    const { error } = subscribe(); await flush();
    expect(error).toHaveBeenCalledOnce();
    expect(localStorage.getItem("woori-high-known:semesters")).not.toContain("2026-2");
  });
});

describe("학기 목록의 최소 경로 조회", () => {
  it("여러 화면이 ID 탐색과 meta 구독을 공유하고 출석·신청·루트 원장을 받지 않는다", async () => {
    const one = subscribe(), two = subscribe(); await flush();
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.fetch).toHaveBeenCalledWith("/api/semester-ids", expect.objectContaining({ headers: { Authorization: "Bearer test-id-token" }, cache: "no-store" }));
    deliver("semesters/2026-2/meta", dated);
    expect([...paths.keys()]).toEqual(["semesters/2026-2/meta"]);
    expect(one.cb).toHaveBeenLastCalledWith([{ id: "2026-2", meta: dated }]);
    expect(two.cb).toHaveBeenCalledOnce();
    for (let i = 0; i < 100; i++) deliver("semesters/2026-2/meta", { ...dated });
    expect(one.cb).toHaveBeenCalledOnce();
    one.off(); expect(paths.get("semesters/2026-2/meta")!.off).not.toHaveBeenCalled();
    // 마지막 화면이 떠나도 받은 목록의 구독은 5분 유지한 뒤 정리한다.
    two.off(); expect(paths.get("semesters/2026-2/meta")!.off).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(paths.get("semesters/2026-2/meta")!.off).toHaveBeenCalledOnce();
  });

  it("설정 기간이 없을 때만 회차를 읽고 기간 편집·추정을 실시간 보존한다", async () => {
    const { cb } = subscribe(); await flush();
    deliver("semesters/2026-2/meta", meta);
    expect(cb).not.toHaveBeenCalled();
    deliver("semesters/2026-2/sessions", { first: { date: "2026-08-29" }, last: { date: "2026-10-23", endDate: "2026-10-24" } });
    expect(cb).toHaveBeenLastCalledWith([{ id: "2026-2", meta: { ...meta, startDate: "2026-08-29", endDate: "2026-10-24" } }]);
    deliver("semesters/2026-2/sessions", { first: { date: "2026-08-29" }, last: { date: "2026-11-07" } });
    expect(cb).toHaveBeenLastCalledWith([{ id: "2026-2", meta: dated }]);
    const sessionOff = paths.get("semesters/2026-2/sessions")!.off;
    deliver("semesters/2026-2/meta", { ...dated, title: "수정" });
    expect(sessionOff).toHaveBeenCalledOnce();
    deliver("semesters/2026-2/meta", { ...meta, endDate: dated.endDate });
    expect(cb).toHaveBeenLastCalledWith([{ id: "2026-2", meta: { ...dated, title: "수정" } }]);
    deliver("semesters/2026-2/sessions", { first: { date: "2026-09-05" } });
    expect(cb).toHaveBeenLastCalledWith([{ id: "2026-2", meta: { ...dated, startDate: "2026-09-05" } }]);
  });

  it("다른 화면의 추가·삭제와 meta 없는 주일 공간을 처리하며 완성된 목록만 발행한다", async () => {
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ ids: ["2026-sunday", "2026-2"] }) });
    const { cb } = subscribe(); await flush();
    deliver("semesters/2026-2/meta", dated); expect(cb).not.toHaveBeenCalled();
    deliver("semesters/2026-sunday/meta", null);
    expect(cb).toHaveBeenCalledOnce();
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ids: ["2026-1", "2026-2"] }) });
    window.dispatchEvent(new Event("focus")); await flush();
    deliver("semesters/2026-1/meta", dated);
    expect(cb).toHaveBeenLastCalledWith([{ id: "2026-2", meta: dated }, { id: "2026-1", meta: dated }]);
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ids: [] }) });
    refreshSemesterList(); await flush();
    expect(cb).toHaveBeenLastCalledWith([]);
    expect(paths.get("semesters/2026-2/meta")!.off).toHaveBeenCalledOnce();
    deliver("semesters/2026-2/meta", { ...dated, title: "삭제 후 지연 응답" });
    expect(cb).toHaveBeenLastCalledWith([]);
  });

  it("실패는 빈 학기로 바꾸지 않고 재시도 성공 시 같은 목록도 복구 알림을 보낸다", async () => {
    const { cb, error } = subscribe(); await flush(); deliver("semesters/2026-2/meta", dated);
    const reason = new Error("permission_denied"); paths.get("semesters/2026-2/meta")!.fail(reason);
    expect(error).toHaveBeenCalledWith(reason); expect(cb).toHaveBeenCalledOnce();
    refreshSemesterList(); await flush(); deliver("semesters/2026-2/meta", dated);
    expect(cb).toHaveBeenCalledTimes(2);
    mocks.fetch.mockRejectedValueOnce(new Error("offline")); refreshSemesterList(); await flush();
    expect(error).toHaveBeenLastCalledWith(expect.objectContaining({ message: "offline" }));
    expect(cb).toHaveBeenCalledTimes(2);
    refreshSemesterList(); await flush(); expect(cb).toHaveBeenCalledTimes(3);
  });

  it("지연 요청·토큰 조회 중 로그아웃·구독 해제를 하면 결과를 내보내지 않는다", async () => {
    let resolve!: (value: unknown) => void;
    mocks.fetch.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const { cb, off } = subscribe(); await flush();
    const signal = mocks.fetch.mock.calls[0][1].signal as AbortSignal;
    off(); expect(signal.aborted).toBe(true);
    resolve({ ok: true, json: async () => ({ ids: ["2026-2"] }) }); await flush();
    expect(mocks.onValue).not.toHaveBeenCalled(); expect(cb).not.toHaveBeenCalled();
    mocks.user!.getIdToken = vi.fn(async () => { mocks.user = null; return "old-account"; });
    subscribe(); await flush(); expect(mocks.fetch).toHaveBeenCalledOnce();
  });

  it("계정이 바뀌면 이전 캐시·실시간 콜백을 새 사용자에게 넘기지 않는다", async () => {
    const old = subscribe(); await flush(); deliver("semesters/2026-2/meta", dated);
    const previous = paths.get("semesters/2026-2/meta")!;
    mocks.user = { uid: "other", getIdToken: async () => "other-token" };
    const current = subscribe(); await flush();
    previous.deliver(snapshot({ ...dated, title: "이전 계정" }));
    expect(old.cb).toHaveBeenCalledOnce(); expect(current.cb).not.toHaveBeenCalled();
    deliver("semesters/2026-2/meta", dated); expect(current.cb).toHaveBeenCalledOnce();
  });

  it("ID 탐색은 1분 간격이고 숨겨진 화면에서는 중지하며 동시 새로고침을 겹치지 않는다", async () => {
    subscribe(); await flush(); deliver("semesters/2026-2/meta", dated);
    await vi.advanceTimersByTimeAsync(60000); expect(mocks.fetch).toHaveBeenCalledTimes(2);
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await vi.advanceTimersByTimeAsync(120000); expect(mocks.fetch).toHaveBeenCalledTimes(2);
    visibility.mockRestore();
    let resolve!: (value: unknown) => void;
    mocks.fetch.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    refreshSemesterList(); await flush(); refreshSemesterList(); refreshSemesterList();
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    resolve({ ok: true, json: async () => ({ ids: ["2026-2"] }) }); await flush();
    expect(mocks.fetch).toHaveBeenCalledTimes(4);
  });

  it.each([{ ok: false, json: async () => ({ error: "internal" }) }, { ok: true, json: async () => ({ ids: ["../private"] }) }, { ok: true, json: async () => ({ ids: null }) }])("잘못된 탐색 응답은 하위 경로를 읽거나 빈 목록으로 성공시키지 않는다", async (response) => {
    mocks.fetch.mockResolvedValue(response); const { cb, error } = subscribe(); await flush();
    expect(error).toHaveBeenCalledOnce(); expect(cb).not.toHaveBeenCalled(); expect(mocks.onValue).not.toHaveBeenCalled();
  });

  it("단건 조회도 ID→meta→필요한 회차만 읽는다", async () => {
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ids: ["2026-1", "2026-2", "2026-sunday"] }) });
    mocks.get.mockImplementation(async (path: string) => snapshot(path === "semesters/2026-1/meta" ? meta : path === "semesters/2026-2/meta" ? dated : path.endsWith("sessions") ? { first: { date: "2026-03-01" } } : null));
    const list = await getSemesters();
    expect(list.map((item) => item.id)).toEqual(["2026-2", "2026-1"]);
    expect(mocks.get.mock.calls.map(([path]) => path).sort()).toEqual(["semesters/2026-1/meta", "semesters/2026-1/sessions", "semesters/2026-2/meta", "semesters/2026-sunday/meta"]);
  });
});

/** 남은 타이머가 없다. jsdom 이 localStorage 변경을 알리려고 예약하는 0초 타이머만 먼저 비운다. */
const noTimers = async () => { await vi.advanceTimersByTimeAsync(0); expect(vi.getTimerCount()).toBe(0); };

describe("메뉴를 옮겨도 학기 목록을 처음부터 다시 읽지 않는다", () => {
  const META = "semesters/2026-2/meta";
  async function leaveWithValue() {
    const first = subscribe(); await flush(); deliver(META, dated); first.off();
    return { first, meta: paths.get(META)! };
  }

  it("떠난 사이 바뀐 내용까지 돌아오자마자 전달하고 ID 목록은 뒤에서 한 번만 다시 묻는다", async () => {
    const { first, meta } = await leaveWithValue();
    meta.deliver(snapshot({ ...dated, title: "떠난 사이 수정" }));
    expect(first.cb).toHaveBeenCalledOnce();
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ids: ["2026-2", "2027-1"] }) });
    const back = subscribe();
    expect(back.cb).toHaveBeenCalledExactlyOnceWith([{ id: "2026-2", meta: { ...dated, title: "떠난 사이 수정" } }]);
    await flush();
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.onValue.mock.calls.filter(([path]) => path === META)).toHaveLength(1);
    deliver("semesters/2027-1/meta", dated);
    expect(back.cb).toHaveBeenLastCalledWith([{ id: "2027-1", meta: dated }, expect.objectContaining({ id: "2026-2" })]);
    expect(back.error).not.toHaveBeenCalled();
  });

  it("유지하는 동안 주기·화면 복귀·온라인 갱신을 멈추고 돌아오면 다시 시작한다", async () => {
    await leaveWithValue();
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    window.dispatchEvent(new Event("focus")); window.dispatchEvent(new Event("online")); document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(mocks.fetch).toHaveBeenCalledOnce();
    subscribe(); await flush(); expect(mocks.fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000); expect(mocks.fetch).toHaveBeenCalledTimes(3);
  });

  it("5분이 지나면 구독을 정리하고, 그 안에 돌아온 화면은 정리 예약에 끊기지 않는다", async () => {
    const { meta } = await leaveWithValue();
    await vi.advanceTimersByTimeAsync(5 * 60_000 - 1); expect(meta.off).not.toHaveBeenCalled();
    const back = subscribe(); await flush();
    await vi.advanceTimersByTimeAsync(10 * 60_000); expect(meta.off).not.toHaveBeenCalled();
    back.off();
    await vi.advanceTimersByTimeAsync(5 * 60_000); expect(meta.off).toHaveBeenCalledOnce();
    expect(mocks.authObservers.size).toBe(0);
    await noTimers();
    expect(subscribe().cb).not.toHaveBeenCalled();
  });

  it("기기가 잠들어 정리 타이머가 밀렸어도 5분 지난 값은 쓰지 않는다", async () => {
    const { meta } = await leaveWithValue();
    vi.setSystemTime(Date.now() + 5 * 60_000);
    expect(subscribe().cb).not.toHaveBeenCalled();
    expect(meta.off).toHaveBeenCalledOnce();
  });

  it("로그아웃하면 바로 폐기하고 같은 계정이 다시 들어와도 이전 값을 전달하지 않는다", async () => {
    const { meta } = await leaveWithValue();
    signIn(null);
    expect(meta.off).toHaveBeenCalledOnce();
    await noTimers();
    signIn("approved");
    expect(subscribe().cb).not.toHaveBeenCalled();
  });

  it("계정이 바뀌면 바로 폐기하고 새 계정에도, 되돌아온 계정에도 이전 값을 전달하지 않는다", async () => {
    const { first, meta } = await leaveWithValue();
    signIn("other");
    expect(meta.off).toHaveBeenCalledOnce();
    const other = subscribe(); await flush();
    meta.deliver(snapshot({ ...dated, title: "이전 계정" }));
    expect(other.cb).not.toHaveBeenCalled();
    signIn("approved");
    expect(subscribe().cb).not.toHaveBeenCalled();
    expect(first.cb).toHaveBeenCalledOnce();
  });

  it("계정 변경 알림보다 새 계정의 화면이 먼저 붙어도 이전 저장소를 폐기한다", async () => {
    const { meta } = await leaveWithValue();
    mocks.user = { uid: "other", getIdToken: async () => "other-token" };
    expect(subscribe().cb).not.toHaveBeenCalled();
    expect(meta.off).toHaveBeenCalledOnce();
  });

  it("보는 화면이 있어도 로그아웃하면 구독을 끊고, 늦은 해제가 새 로그인의 구독을 건드리지 않는다", async () => {
    const old = subscribe(); await flush(); deliver(META, dated);
    const meta = paths.get(META)!;
    signIn(null); expect(meta.off).toHaveBeenCalledOnce();
    signIn("approved");
    const current = subscribe(); await flush(); deliver(META, dated);
    old.off();
    deliver(META, { ...dated, title: "새 로그인" });
    expect(current.cb).toHaveBeenLastCalledWith([{ id: "2026-2", meta: { ...dated, title: "새 로그인" } }]);
    expect(old.cb).toHaveBeenCalledOnce();
  });

  it("ID 를 받고 첫 목록이 완성되기 전에 떠나면 구독을 바로 끊는다", async () => {
    const { cb, off } = subscribe(); await flush(); off();
    expect(paths.get(META)!.off).toHaveBeenCalledOnce();
    await noTimers();
    subscribe(); await flush(); deliver(META, dated);
    expect(cb).not.toHaveBeenCalled(); expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it.each(["화면이 보던 중", "유지하던 중"])("%s 실패한 목록은 남기지 않고 돌아온 화면이 새로 시도한다", async (when) => {
    const first = subscribe(); await flush(); deliver(META, dated);
    const meta = paths.get(META)!;
    if (when === "유지하던 중") first.off();
    meta.fail(new Error("permission_denied"));
    first.off();
    expect(meta.off).toHaveBeenCalledOnce();
    await noTimers();
    const back = subscribe();
    expect(back.cb).not.toHaveBeenCalled(); expect(back.error).not.toHaveBeenCalled();
    await flush(); deliver(META, dated);
    expect(back.cb).toHaveBeenCalledExactlyOnceWith([{ id: "2026-2", meta: dated }]);
    expect(back.error).not.toHaveBeenCalled();
  });
});

describe("학기별 읽기를 meta 와 함께 시작하기", () => {
  it("첫 목록이 완성되기 전에만 허용된 ID를 meta 구독보다 먼저 알린다", async () => {
    const order: string[] = [];
    mocks.onValue.mockImplementation((path: string, callback: (snap: DataSnapshot) => void, fail: (error: Error) => void) => {
      order.push(path); const off = vi.fn(); paths.set(path, { deliver: callback, fail, off }); return off;
    });
    const onIds = vi.fn((ids: string[]) => { order.push(`ids:${ids}`); });
    const cb = vi.fn();
    stops.push(subscribeSemesters(cb, vi.fn(), onIds)); await flush();
    expect(order).toEqual(["ids:2026-2", "semesters/2026-2/meta"]);
    const late = vi.fn(); stops.push(subscribeSemesters(vi.fn(), vi.fn(), late));
    expect(late).toHaveBeenCalledExactlyOnceWith(["2026-2"]);
    deliver("semesters/2026-2/meta", dated); expect(cb).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event("focus")); await flush();
    const ready = vi.fn(); stops.push(subscribeSemesters(vi.fn(), vi.fn(), ready));
    expect(onIds).toHaveBeenCalledOnce(); expect(ready).not.toHaveBeenCalled();
  });

  it("ID 조회가 거절되거나 그 사이 계정이 바뀌면 ID를 알리지 않는다", async () => {
    mocks.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ code: "forbidden" }) });
    const onIds = vi.fn();
    stops.push(subscribeSemesters(vi.fn(), vi.fn(), onIds)); await flush();
    signIn(null); signIn("approved");
    let resolve!: (value: unknown) => void;
    mocks.fetch.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    stops.push(subscribeSemesters(vi.fn(), vi.fn(), onIds)); await flush();
    signIn("other"); resolve({ ok: true, json: async () => ({ ids: ["2026-2"] }) }); await flush();
    expect(onIds).not.toHaveBeenCalled();
  });
});

it("학기별 구독은 대상이 바뀌어도 남은 학기를 다시 읽지 않는다", () => {
  const offs: Record<string, ReturnType<typeof vi.fn<() => void>>> = {};
  const open = vi.fn((id: string) => (offs[id] = vi.fn<() => void>()));
  const terms = termSubscriptions(open);
  terms.sync(["a", "b"]); terms.sync(["b", "c"]);
  expect(open.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c"]);
  expect(offs.a).toHaveBeenCalledOnce(); expect(offs.b).not.toHaveBeenCalled();
  terms.stop(); terms.stop();
  expect(offs.a).toHaveBeenCalledOnce(); expect(offs.b).toHaveBeenCalledOnce(); expect(offs.c).toHaveBeenCalledOnce();
});
