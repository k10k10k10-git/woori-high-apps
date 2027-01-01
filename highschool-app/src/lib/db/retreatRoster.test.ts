// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Account = { uid: string; getIdToken: () => Promise<string> } | null;
const mocks = vi.hoisted(() => ({ onValue: vi.fn(), fetch: vi.fn(), user: null as Account, watchers: new Set<() => void>() }));
vi.mock("@/lib/rtdb", () => ({ ref: (_db: unknown, path: string) => path, onValue: mocks.onValue }));
vi.mock("@/lib/firebase", () => ({ db: {}, auth: { get currentUser() { return mocks.user; } } }));
vi.mock("@/lib/supabaseAuth", () => ({
  onAuthStateChanged: (_auth: unknown, next: () => void) => { mocks.watchers.add(next); return () => mocks.watchers.delete(next); },
}));
import * as rosterModule from "./retreatRoster";
import type { RetreatRosterSnapshot } from "./retreatRoster";
const { getRetreatRoster, subscribeRetreatRoster } = rosterModule;

const FIELDS = ["participants", "groups", "rooms", "cellColors", "partialAttendances"];
type Node = { path: string; change: () => void; fail: (error: Error) => void; off: ReturnType<typeof vi.fn> };
type Reply = { ok: boolean; status: number; json: () => Promise<unknown> };
let nodes: Node[] = [];
let replies: { url: string; token: string; signal?: AbortSignal; resolve: (reply: Reply) => void }[] = [];
let stops: (() => void)[] = [];

const live = (field: string) => nodes.filter((node) => node.path === `retreats/camp/${field}` && !node.off.mock.calls.length);
const change = (field: string) => live(field).forEach((node) => node.change());
const firstValues = () => FIELDS.forEach(change);
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
/** 전체 명단 역할의 응답. 명단이 행사 노드와 상관없이 정해진다. */
const ok = (name: string, year = 2026): Reply => ({ ok: true, status: 200, json: async () => ({ year, studentsInClasses: true, classes: { "1-1-1": { students: { s: { name } } } } }) });
/** 현장·조장처럼 행사 노드로 학생을 고르는 역할의 응답. */
const okPartial = (name: string): Reply => ({ ok: true, status: 200, json: async () => ({ year: 2026, students: { "1_s": { name } }, classes: {} }) });
const error = (status: number, message: string): Reply => ({ ok: false, status, json: async () => ({ error: message }) });
const answer = async (reply: Reply) => { replies.at(-1)!.resolve(reply); await tick(); };
const names = (callback: ReturnType<typeof vi.fn>) => callback.mock.calls.map(([roster]) => (roster as RetreatRosterSnapshot).students["1_s"]?.name);
const signIn = (uid: string | null, notify = true) => {
  mocks.user = uid ? { uid, getIdToken: async () => `token-${uid}` } : null;
  if (notify) [...mocks.watchers].forEach((watch) => watch());
};
function open(retreatId = "camp", year = 2026) {
  const callback = vi.fn(), onError = vi.fn();
  const off = subscribeRetreatRoster(retreatId, year, callback, onError);
  stops.push(off);
  return { callback, onError, off };
}
/** 첫 명단까지 받은 화면 하나. */
async function opened(name = "처음") {
  const view = open();
  firstValues();
  await tick(150);
  await answer(ok(name));
  return view;
}
const visibility = (state: "visible" | "hidden") => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  nodes = []; replies = []; stops = [];
  signIn("teacher", false);
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockReset().mockImplementation((url: string, init: { signal?: AbortSignal; headers: { Authorization: string } }) =>
    new Promise<Reply>((resolve, reject) => {
      replies.push({ url, token: init.headers.Authorization, signal: init.signal, resolve });
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
  mocks.onValue.mockReset().mockImplementation((path: string, next: () => void, fail: (error: Error) => void) => {
    const node = { path, change: next, fail, off: vi.fn() };
    nodes.push(node);
    return node.off;
  });
});
afterEach(async () => {
  stops.forEach((off) => off());
  await tick(30_000);
  expect(mocks.watchers.size).toBe(0);
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

describe("수련회 명단 구독 공유", () => {
  it("구독이 여러 개여도 요청 하나와 노드 구독 한 벌만 쓰고, 노드 첫 값으로 다시 부르지 않는다", async () => {
    const views = [open(), open(), open()];
    await tick(200);
    firstValues();
    await tick(200);
    expect(mocks.onValue).toHaveBeenCalledTimes(5);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(replies[0].signal?.aborted).toBe(false);
    await answer(ok("처음"));
    views.forEach((view) => expect(names(view.callback)).toEqual(["처음"]));
    await tick(1_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("수련회나 연도가 다르면 나누어 읽는다", async () => {
    open("camp", 2026); open("camp", 2027); open("other", 2026);
    await tick(1_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
  });

  it("명단은 노드 첫 값을 기다리지 않고 화면을 열자마자 부른다", async () => {
    open();
    await tick();
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("행사 노드로 고르는 명단은 먼저 온 첫 값도 놓치지 않게 한 번만 더 읽는다", async () => {
    const { callback } = open();
    firstValues();
    await tick(200);
    await answer(okPartial("먼저"));
    await tick(150);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    await answer(okPartial("나중"));
    await tick(1_000);
    expect(names(callback)).toEqual(["먼저", "나중"]);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("행사 노드로 고르는 명단은 뒤늦은 첫 값을 변경으로 보아 한 번 더 읽는다", async () => {
    const { callback } = open();
    await tick(1_000);
    await answer(okPartial("먼저"));
    firstValues();
    await tick(150);
    await answer(okPartial("나중"));
    expect(names(callback)).toEqual(["먼저", "나중"]);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("한 번의 변경에는 구독 수와 관계없이 한 번만 다시 부른다", async () => {
    const first = await opened();
    const second = open();
    change("groups"); change("participants");
    await tick(150);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    await answer(ok("바뀜"));
    expect(names(first.callback)).toEqual(["처음", "바뀜"]);
    expect(names(second.callback)).toEqual(["처음", "바뀜"]);
    await tick(1_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("요청 중에 여러 번 바뀌면 취소하지 않고 끝난 뒤 한 번만 더 읽는다", async () => {
    const { callback } = await opened();
    change("groups");
    await tick(150);
    const running = replies.at(-1)!;
    change("rooms"); await tick(150);
    change("participants"); await tick(150);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(running.signal?.aborted).toBe(false);
    await answer(ok("중간"));
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    await answer(ok("마지막"));
    expect(names(callback)).toEqual(["처음", "중간", "마지막"]);
    await tick(1_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
  });

  it("요청이 끝나기 직전의 변경도 놓치지 않는다", async () => {
    const { callback } = await opened();
    change("groups");
    await tick(150);
    change("rooms");
    await answer(ok("중간"));
    await tick(150);
    await answer(ok("마지막"));
    expect(names(callback)).toEqual(["처음", "중간", "마지막"]);
  });

  it("늦게 붙은 구독은 요청 없이 마지막 값을 바로 받는다", async () => {
    await opened();
    const late = open();
    expect(names(late.callback)).toEqual(["처음"]);
    await tick(1_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("한 구독이 끝나도 나머지는 계속 받고, 끝난 구독에는 보내지 않는다", async () => {
    const first = await opened();
    const second = open();
    first.off(); first.off();
    await tick(40_000);
    change("groups");
    await tick(150);
    await answer(ok("바뀜"));
    expect(names(first.callback)).toEqual(["처음"]);
    expect(names(second.callback)).toEqual(["처음", "바뀜"]);
  });

  it("보는 화면이 1분마다 한 번 읽고, 숨은 탭은 쉬다가 돌아올 때 한 번에 따라잡는다", async () => {
    const { callback } = await opened();
    open();
    await tick(60_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    await answer(ok("1분"));
    visibility("hidden");
    change("groups");
    await tick(300_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    visibility("visible");
    await tick();
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    await answer(ok("돌아옴"));
    expect(names(callback)).toEqual(["처음", "1분", "돌아옴"]);
  });

  it("한 화면의 처리 오류가 다른 화면의 전달을 막지 않는다", async () => {
    const onError = vi.fn();
    stops.push(subscribeRetreatRoster("camp", 2026, () => { throw new Error("화면 오류"); }, onError));
    const other = await opened();
    expect(onError).toHaveBeenCalledExactlyOnceWith(new Error("화면 오류"));
    expect(names(other.callback)).toEqual(["처음"]);
  });
});

describe("수련회 명단 정리와 계정 경계", () => {
  it("마지막 구독이 끝나면 30초만 두었다가 버린다", async () => {
    const first = await opened();
    first.off();
    await tick(29_000);
    const again = open();
    expect(names(again.callback)).toEqual(["처음"]);
    again.off();
    await tick(29_999);
    expect(live("groups")).toHaveLength(1);
    await tick(1);
    FIELDS.forEach((field) => expect(live(field)).toHaveLength(0));
    const fresh = open();
    expect(fresh.callback).not.toHaveBeenCalled();
    firstValues();
    await tick(150);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("보는 화면이 없는 동안 바뀌면 다시 열 때 읽는다", async () => {
    const first = await opened();
    first.off();
    change("groups");
    await tick(1_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    const again = open();
    await tick();
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    await answer(ok("바뀜"));
    expect(names(again.callback)).toEqual(["처음", "바뀜"]);
  });

  it.each([null, "other"])("로그아웃·계정 교체(%s) 즉시 버리고 늦은 응답도 전달하지 않는다", async (next) => {
    const before = await opened("이전 사람");
    change("groups");
    await tick(150);
    const running = replies.at(-1)!;
    signIn(next);
    expect(running.signal?.aborted).toBe(true);
    FIELDS.forEach((field) => expect(live(field)).toHaveLength(0));
    running.resolve(ok("이전 사람 늦은 값"));
    await tick();
    expect(names(before.callback)).toEqual(["이전 사람"]);
    const after = open();
    firstValues();
    await tick(150);
    expect(after.callback).not.toHaveBeenCalled();
    if (!next) { expect(after.onError).toHaveBeenCalledOnce(); return; }
    expect(replies.at(-1)!.token).toBe("Bearer token-other");
    await answer(ok("새 사람"));
    expect(names(after.callback)).toEqual(["새 사람"]);
    expect(names(before.callback)).toEqual(["이전 사람"]);
  });

  it("계정이 바뀌는 중이라 아직 알림이 없어도 이전 명단을 전달하지 않는다", async () => {
    const before = await opened("이전 사람");
    change("groups");
    await tick(150);
    signIn(null, false);
    await answer(ok("늦은 값"));
    const during = open();
    signIn("other", false);
    const after = open();
    expect(names(before.callback)).toEqual(["이전 사람"]);
    expect(during.callback).not.toHaveBeenCalled();
    expect(after.callback).not.toHaveBeenCalled();
    signIn("other");
  });

  it.each([
    ["403", error(403, "권한이 없습니다."), "권한이 없습니다."],
    ["401", error(401, "다시 로그인해 주세요."), "다시 로그인해 주세요."],
    ["역할이 없어진 계정의 빈 응답", { ok: true, status: 200, json: async () => ({ students: {} }) }, "수련회 연도가 바뀌었습니다. 새로고침해 주세요."],
  ])("%s 뒤에는 가진 명단을 버리고 오류를 알린다", async (_label, reply, message) => {
    const first = await opened();
    change("groups");
    await tick(150);
    await answer(reply);
    expect(first.onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message }));
    const late = open();
    expect(late.callback).not.toHaveBeenCalled();
    await tick();
    await answer(ok("권한 복구"));
    expect(names(late.callback)).toEqual(["권한 복구"]);
  });

  it("한 번 읽기가 403이면 함께 쓰던 명단도 버린다", async () => {
    const first = await opened();
    const read = getRetreatRoster("camp", 2026);
    const rejected = expect(read).rejects.toThrow("권한이 없습니다.");
    await tick();
    await answer(error(403, "권한이 없습니다."));
    await rejected;
    expect(first.onError).toHaveBeenCalledOnce();
    expect(open().callback).not.toHaveBeenCalled();
  });

  it("일시 오류는 알리되 명단을 두고, 다음 주기나 새 화면에서 다시 읽는다", async () => {
    const first = await opened();
    change("groups");
    await tick(150);
    await answer(error(503, "잠시 후 다시 시도해 주세요."));
    expect(first.onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: "잠시 후 다시 시도해 주세요." }));
    await tick(60_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    await answer(error(503, "잠시 후 다시 시도해 주세요."));
    const late = open();
    expect(names(late.callback)).toEqual(["처음"]);
    await tick();
    expect(mocks.fetch).toHaveBeenCalledTimes(4);
    await answer(ok("복구"));
    expect(names(first.callback)).toEqual(["처음", "복구"]);
    expect(names(late.callback)).toEqual(["처음", "복구"]);
  });

  it("응답이 오지 않으면 30초 뒤 오류로 끝내고 다시 부를 수 있다", async () => {
    const { callback, onError } = open();
    firstValues();
    await tick(30_200);
    expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: "수련회 명단을 불러오지 못했습니다." }));
    await tick(30_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    await answer(ok("복구"));
    expect(names(callback)).toEqual(["복구"]);
  });

  it("거부된 노드 구독은 알리고, 화면을 다시 열 때 새로 붙인다", async () => {
    const first = open();
    live("groups")[0].fail(new Error("permission_denied"));
    FIELDS.filter((field) => field !== "groups").forEach(change);
    await tick(150);
    await answer(ok("처음"));
    expect(first.onError).toHaveBeenCalledExactlyOnceWith(new Error("permission_denied"));
    expect(names(first.callback)).toEqual(["처음"]);
    open();
    expect(mocks.onValue).toHaveBeenCalledTimes(6);
    expect(live("groups")).toHaveLength(1);
  });
});

describe("한 번 읽기", () => {
  it("저장의 바탕이 되는 읽기는 구독 값이나 진행 중인 요청을 쓰지 않고 새로 읽는다", async () => {
    await opened();
    change("groups");
    await tick(150);
    const read = getRetreatRoster("camp", 2026);
    await tick();
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    await answer(ok("방금"));
    expect((await read).students["1_s"].name).toBe("방금");
  });

  it("보이기만 하는 읽기는 구독의 요청에 합류하고, 값이 있으면 그 값을 쓴다", async () => {
    const first = rosterModule.getSharedRetreatRoster("camp", 2026);
    open();
    live("groups")[0].fail(new Error("permission_denied"));
    FIELDS.filter((field) => field !== "groups").forEach(change);
    await tick(150);
    await answer(ok("처음"));
    expect((await first).students["1_s"].name).toBe("처음");
    expect((await rosterModule.getSharedRetreatRoster("camp", 2026)).students["1_s"].name).toBe("처음");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    change("groups"); change("rooms");
    await tick(150);
    await answer(error(403, "권한이 없습니다."));
    const denied = expect(rosterModule.getSharedRetreatRoster("camp", 2026)).rejects.toThrow("권한이 없습니다.");
    await tick();
    await answer(error(403, "권한이 없습니다."));
    await denied;
  });

  it("classes만 온 응답에서 students를 만들고, 둘 다 온 응답은 그대로 쓴다", async () => {
    const classes = { "1-2-3": { teacher: "담임", students: { s: { name: "학생" } } } };
    const read = getRetreatRoster("camp", 2026);
    await tick();
    expect(replies[0].url).toBe("/api/retreat-students?retreatId=camp&students=classes");
    await answer({ ok: true, status: 200, json: async () => ({ year: 2026, studentsInClasses: true, classes }) });
    expect(await read).toEqual({ year: 2026, classes, students: { "1_s": { id: "1_s", name: "학생", buNum: 1, grade: 2, class: 3 } } });
    const old = getRetreatRoster("camp", 2026);
    await tick();
    await answer(okPartial("옛 응답"));
    expect((await old).students["1_s"].name).toBe("옛 응답");
  });
});
