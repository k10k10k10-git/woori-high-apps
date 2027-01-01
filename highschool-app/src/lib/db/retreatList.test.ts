// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/rtdb/testing/fakeSupabase";
import type { RtdbDatabase } from "@/lib/rtdb/database";
import type { Node } from "@/lib/rtdb/tree";

// 실제 rtdb 모듈을 가짜 Supabase 위에서 돌려, 어떤 경로를 서버에 묻는지까지 그대로 본다.
type FakeUser = { uid: string; getIdToken: () => Promise<string> };
const mocks = vi.hoisted(() => ({
  db: null as unknown,
  user: null as FakeUser | null,
  observers: new Set<{ next: (user: FakeUser | null) => void; error?: (error: Error) => void }>(),
}));
vi.mock("@/lib/firebase", () => ({
  get db() { return mocks.db; },
  auth: { get currentUser() { return mocks.user; } },
}));
vi.mock("@/lib/supabaseAuth", () => ({
  onAuthStateChanged: (_auth: unknown, next: (user: FakeUser | null) => void, error?: (error: Error) => void) => {
    const observer = { next, error };
    mocks.observers.add(observer);
    return () => { mocks.observers.delete(observer); };
  },
}));
vi.mock("@/features/activityLog/write", async () => {
  const rtdb = await import("@/lib/rtdb");
  return { auditedSet: rtdb.set, auditedUpdate: rtdb.update };
});
import { createDatabase } from "@/lib/rtdb/database";
import { createRetreat, deleteRetreat, getRetreatIds, subscribeToRetreats } from "./retreats";

const MINUTE = 60_000;
const winter = { name: "겨울 수련회", year: 2027, sheetId: "s", sheetGid: "0", createdAt: 2, groupCount: 3, startDate: "2027-01-15", endDate: "2027-01-17" };
const summer = { name: "여름 수련회", year: 2026, sheetId: "", sheetGid: "", createdAt: 1, groupCount: 0 };
const heavy = { participants: { p1: { name: "합성 학생" } }, groups: { g1: { name: "1조" } }, iguard: { posts: { a: { name: "입구" } } } };
const fetchMock = vi.fn();
const stops: (() => void)[] = [];
let fake: FakeSupabase;
let database: RtdbDatabase;

const account = (uid: string): FakeUser => ({ uid, getIdToken: async () => `token-${uid}` });
/** 실제 auth 모듈처럼 currentUser 를 먼저 바꾸고 관찰자에게 알린다. */
function changeUser(user: FakeUser | null) {
  mocks.user = user;
  [...mocks.observers].forEach((observer) => observer.next(user));
}
const settle = (ms = 50) => vi.advanceTimersByTimeAsync(ms);
const reads = () => fake.calls.filter((call) => call.fn.startsWith("rtdb_get"))
  .flatMap((call) => (call.args.p_paths as string[] | undefined) ?? [call.args.p_path as string]);
const requests = () => fetchMock.mock.calls.length + fake.calls.filter((call) => call.fn.startsWith("rtdb_get")).length;
function subscribe() {
  const cb = vi.fn(), error = vi.fn();
  const off = subscribeToRetreats(cb, error);
  stops.push(off);
  return { cb, error, off };
}
const names = (cb: ReturnType<typeof vi.fn>) => cb.mock.calls.map(([list]) => (list as { name: string }[]).map((item) => item.name));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  fake = new FakeSupabase({ retreats: { "-b": { ...winter, ...heavy }, "-a": { ...summer, ...heavy } } });
  database = createDatabase({ client: () => fake, realtime: true, watchEnvironment: false, refreshDelayMs: 0, retryDelayMs: () => 5 });
  mocks.db = database;
  mocks.observers.clear();
  mocks.user = account("one");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => {
    const retreats = (fake.data as { retreats?: Record<string, Node> } | null)?.retreats ?? {};
    return { ok: true, status: 200, json: async () => ({ ids: Object.keys(retreats) }) };
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  stops.splice(0).forEach((off) => off());
  changeUser(null); // 유지 중인 구독까지 비운다.
  database._repo.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("수련회 목록의 최소 경로 조회", () => {
  it("retreats 뿌리나 참가자·현장 자료를 읽지 않고 필요한 칸만 한 번에 묻는다", async () => {
    const one = subscribe(), two = subscribe();
    await settle();
    expect(reads()).not.toContain("retreats");
    expect(new Set(reads().map((path) => path.split("/").length))).toEqual(new Set([3]));
    expect(reads().some((path) => /participants|groups$|iguard/.test(path))).toBe(false);
    expect(fake.callsOf("rtdb_get_many")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/retreat-ids", expect.objectContaining({ headers: { Authorization: "Bearer token-one" }, cache: "no-store" }));
    // 예전 구독과 같은 키 순서·같은 값 모양.
    expect(one.cb).toHaveBeenCalledExactlyOnceWith([{ id: "-a", ...summer }, { id: "-b", ...winter }]);
    expect(two.cb).toHaveBeenCalledOnce();
  });

  it("목록의 칸이 바뀌면 바로 반영한다", async () => {
    const { cb } = subscribe();
    await settle();
    fake.externalWrite({ "retreats/-a/name": "이름 수정" });
    await settle();
    expect(names(cb).at(-1)).toEqual(["이름 수정", "겨울 수련회"]);
  });

  it("응답을 받기 전에는 빈 목록을 알리지 않고, 실제로 비어 있을 때만 빈 목록을 알린다", async () => {
    const first = subscribe();
    await settle();
    expect(names(first.cb)).toEqual([["여름 수련회", "겨울 수련회"]]);
    first.off();
    changeUser(null);
    fake.data = null;
    changeUser(account("one"));
    const empty = subscribe();
    expect(empty.cb).not.toHaveBeenCalled();
    await settle();
    expect(empty.cb).toHaveBeenCalledExactlyOnceWith([]);
    expect(empty.error).not.toHaveBeenCalled();
  });
});

describe("떠난 뒤 5분 유지", () => {
  it("돌아오면 추가 요청 없이 즉시 전달하고 그동안 바뀐 값도 담는다", async () => {
    const first = subscribe();
    await settle();
    first.off();
    fake.externalWrite({ "retreats/-a/name": "떠난 사이 수정" });
    await settle();
    const before = requests();
    const back = subscribe();
    expect(names(back.cb)).toEqual([["떠난 사이 수정", "겨울 수련회"]]);
    await settle();
    expect(requests()).toBe(before);
    expect(back.cb).toHaveBeenCalledOnce();
    expect(first.cb).toHaveBeenCalledOnce();
  });

  it("5분이 지나면 정리하고, 그 전에 돌아온 화면의 구독은 끊지 않는다", async () => {
    subscribe().off();
    const first = subscribe();
    await settle();
    first.off();
    await settle(4 * MINUTE);
    const back = subscribe();
    expect(back.cb).toHaveBeenCalledOnce();
    await settle(2 * MINUTE);
    fake.externalWrite({ "retreats/-a/name": "계속 구독" });
    await settle();
    expect(names(back.cb).at(-1)).toEqual(["계속 구독", "겨울 수련회"]);
    back.off();
    await settle(5 * MINUTE + 1000);
    const count = requests();
    await settle(3 * MINUTE);
    expect(requests()).toBe(count); // 주기 갱신도 멈췄다.
    expect(mocks.observers.size).toBe(0);
    const later = subscribe();
    expect(later.cb).not.toHaveBeenCalled();
    await settle();
    expect(later.cb).toHaveBeenCalledOnce();
  });

  it("첫 값을 받기 전에 떠나면 바로 정리한다", async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => { signal = init.signal ?? undefined; return new Promise(() => {}); });
    const { cb, error, off } = subscribe();
    await settle();
    off();
    expect(signal?.aborted).toBe(true);
    expect(mocks.observers.size).toBe(0);
    await settle(MINUTE);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(reads()).toEqual([]);
    expect(cb).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});

describe("로그아웃·계정 교체", () => {
  it.each([["로그아웃", null], ["계정 교체", account("two")]])("%s 하면 유지 중인 목록을 즉시 버리고 이전 사람의 값을 전달하지 않는다", async (_label, nextUser) => {
    const old = subscribe();
    await settle();
    old.off();
    changeUser(nextUser);
    await settle(0);
    const count = requests();
    await settle(2 * MINUTE);
    expect(requests()).toBe(count); // 타이머·구독이 남아 있지 않다.
    changeUser(account("two"));
    fake.data = { retreats: { "-c": { ...summer, name: "둘째 사람 목록" } } };
    const current = subscribe();
    expect(current.cb).not.toHaveBeenCalled();
    await settle();
    expect(names(current.cb)).toEqual([["둘째 사람 목록"]]);
    expect(fetchMock.mock.calls.at(-1)![1].headers).toEqual({ Authorization: "Bearer token-two" });
    expect(old.cb).toHaveBeenCalledOnce();
  });

  it("같은 사람이 나갔다 다시 들어와도 앞 로그인의 값을 쓰지 않는다", async () => {
    const old = subscribe();
    await settle();
    old.off();
    changeUser(null);
    changeUser(account("one"));
    const back = subscribe();
    expect(back.cb).not.toHaveBeenCalled();
    await settle();
    expect(back.cb).toHaveBeenCalledOnce();
  });

  it("화면이 붙어 있는 채 계정이 바뀌어도 이전 구독의 늦은 값을 전하지 않는다", async () => {
    const old = subscribe();
    await settle();
    mocks.user = null; // 새 계정 신원을 확인하는 동안(관찰자 알림 전)
    fake.externalWrite({ "retreats/-a/name": "늦은 값" });
    await settle();
    expect(old.cb).toHaveBeenCalledOnce();
    changeUser(account("two"));
    fake.externalWrite({ "retreats/-a/name": "더 늦은 값" });
    await settle();
    expect(old.cb).toHaveBeenCalledOnce();
  });

  it("토큰을 받는 중 로그아웃하면 목록을 묻지 않고, 로그인 없이 구독하면 오류로 끝낸다", async () => {
    mocks.user = { uid: "one", getIdToken: async () => { changeUser(null); return "old"; } };
    const { cb } = subscribe();
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(cb).not.toHaveBeenCalled();
    const guest = subscribe();
    expect(guest.error).toHaveBeenCalledOnce();
  });
});

describe("오류와 갱신", () => {
  it.each([
    { ok: false, status: 503, json: async () => ({ error: "internal" }) },
    { ok: false, status: 403, json: async () => ({ error: "forbidden" }) },
    { ok: true, status: 200, json: async () => ({ ids: ["../private"] }) },
    { ok: true, status: 200, json: async () => ({ ids: null }) },
  ])("ID 조회 실패는 빈 목록이 아니라 오류로 알리고, 다시 붙으면 새로 시도한다", async (response) => {
    fetchMock.mockResolvedValueOnce(response);
    const { cb, error, off } = subscribe();
    await settle();
    expect(error).toHaveBeenCalledOnce();
    expect(cb).not.toHaveBeenCalled();
    expect(reads()).toEqual([]);
    off();
    const retry = subscribe();
    expect(retry.error).not.toHaveBeenCalled();
    await settle();
    expect(retry.cb).toHaveBeenCalledOnce();
    expect(retry.error).not.toHaveBeenCalled();
  });

  it("칸 읽기가 거절되면 한 번만 알리고, 다른 화면이 남아 있어도 다시 붙으면 새로 시도한다", async () => {
    fake.denyRead = () => true;
    const one = subscribe();
    await settle();
    expect(one.error).toHaveBeenCalledOnce();
    expect(one.cb).not.toHaveBeenCalled();
    fake.denyRead = () => false;
    const two = subscribe();
    expect(two.error).not.toHaveBeenCalled();
    await settle();
    expect(two.cb).toHaveBeenCalledOnce();
    expect(one.cb).toHaveBeenCalledOnce();
  });

  it("연결이 끊겨 첫 값이 오지 않으면 오류로 로딩을 끝내고, 늦게 도착하면 복구한다", async () => {
    fake.online = false;
    const { cb, error } = subscribe();
    await settle(21_000);
    expect(error).toHaveBeenCalledOnce();
    expect(cb).not.toHaveBeenCalled();
    fake.online = true;
    await settle(1000);
    expect(cb).toHaveBeenCalledOnce();
  });

  it("이미 받은 목록은 주기 갱신이 잠깐 실패해도 유지하고, 권한이 사라졌으면 오류로 바꾼다", async () => {
    const { cb, error } = subscribe();
    await settle();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await settle(MINUTE);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(error).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) });
    await settle(MINUTE);
    expect(error).toHaveBeenCalledOnce();
    expect(cb).toHaveBeenCalledOnce();
  });

  it("내가 만들거나 지운 수련회는 기다리지 않고, 다른 사람이 만든 것은 1분 안에 나타난다", async () => {
    const { cb } = subscribe();
    await settle();
    const id = await Promise.all([createRetreat({ ...summer, name: "새 수련회" }), settle()]).then(([created]) => created);
    expect(names(cb).at(-1)).toContain("새 수련회");
    await Promise.all([deleteRetreat(id), settle()]);
    expect(names(cb).at(-1)).toEqual(["여름 수련회", "겨울 수련회"]);

    fake.externalWrite({ "retreats/-c": { ...summer, name: "다른 사람이 만든 것" } });
    await settle(MINUTE);
    expect(names(cb).at(-1)).toContain("다른 사람이 만든 것");
    fake.externalWrite({ "retreats/-c": null });
    await settle();
    expect(names(cb).at(-1)).toEqual(["여름 수련회", "겨울 수련회"]);
    // 지워지는 도중 이름이 빈 수련회를 내보낸 적이 없다.
    expect(names(cb).flat()).not.toContain("");
  });

  it("숨겨진 화면에서는 주기 갱신을 멈춘다", async () => {
    subscribe();
    await settle();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await settle(2 * MINUTE);
    expect(fetchMock).toHaveBeenCalledOnce();
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ID만 필요한 곳은 수련회 내용을 읽지 않고 키 순서로 받는다", async () => {
    await expect(getRetreatIds()).resolves.toEqual(["-a", "-b"]);
    expect(reads()).toEqual([]);
    mocks.user = null;
    await expect(getRetreatIds()).rejects.toThrow("로그인");
  });
});

describe("지난번 번호로 먼저 읽기", () => {
  const remember = (ids: string[]) => localStorage.setItem("woori-high-known:retreats", JSON.stringify({ uid: "one", ids }));
  const delayIds = (ids: string[], ms: number) => fetchMock.mockImplementation(() => new Promise((resolve) =>
    setTimeout(() => resolve({ ok: true, status: 200, json: async () => ({ ids }) }), ms)));

  it("서버 답보다 먼저 그리고, 답이 오면 확인된 목록을 한 번 더 전한다", async () => {
    remember(["-a"]);
    delayIds(["-a", "-b"], 500);
    const { cb } = subscribe();
    await settle(100);
    expect(names(cb)).toEqual([["여름 수련회"]]);
    expect(cb.mock.calls[0][1]).toBe(true);
    await settle(600);
    expect(names(cb).at(-1)).toEqual(["여름 수련회", "겨울 수련회"]);
    expect(cb.mock.calls.at(-1)).toHaveLength(1);
  });

  it("지워진 수련회만 적혀 있으면 서버가 답하기 전에 빈 목록을 알리지 않는다", async () => {
    remember(["-gone"]);
    delayIds([], 500);
    const { cb, error } = subscribe();
    await settle(100);
    expect(cb).not.toHaveBeenCalled();
    await settle(600);
    expect(names(cb)).toEqual([[]]);
    expect(error).not.toHaveBeenCalled();
  });

  it("번호만 적고 이름은 적지 않으며, 로그아웃하면 지운다", async () => {
    subscribe();
    await settle();
    const saved = localStorage.getItem("woori-high-known:retreats")!;
    expect(JSON.parse(saved)).toEqual({ uid: "one", ids: ["-a", "-b"] });
    changeUser(null);
    expect(localStorage.getItem("woori-high-known:retreats")).toBeNull();
  });
});
