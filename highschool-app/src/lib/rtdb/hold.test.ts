// 떠난 구독의 값 잠깐 남기기(held)와 처음 읽기·다시 읽기 두 줄.
// 이름이 "안전:" 으로 시작하는 시험은 보호 장치를 지키는 시험이다 — 그 보호 코드를 지우면 실패해야 한다.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDatabase, type RtdbDatabase } from "./database";
import { canHold, changesRoles, stripPrivate } from "./holdPolicy";
import { get, onValue, ref, runTransaction, set, update } from "./index";
import type { RepoOptions } from "./repo";
import { FakeSupabase } from "./testing/fakeSupabase";

const databases: RtdbDatabase[] = [];
afterEach(() => databases.splice(0).forEach((db) => db._repo.dispose()));

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** 로그인·실시간 연결까지 끝난 상태. 경로는 모두 retreats 아래(남겨도 되는 노드)를 쓴다. */
async function setup(initial: unknown, options: Partial<RepoOptions> = {}) {
  const fake = new FakeSupabase(initial);
  let notifyAuth: (event: string, session: { user?: { id?: string } } | null) => void = () => {};
  const client = Object.assign(fake, {
    auth: {
      onAuthStateChange: (callback: typeof notifyAuth) => {
        notifyAuth = callback;
        callback("INITIAL_SESSION", { user: { id: "user-a" } });
        return {};
      },
    },
  });
  const db = createDatabase({
    client: () => client as never, realtime: true, watchEnvironment: true, refreshDelayMs: 0, retryDelayMs: () => 5, ...options,
  });
  databases.push(db);
  db._repo.start();
  fake.setRealtimeStatus("SUBSCRIBED");
  const login = (id: string | null) => notifyAuth(id ? "SIGNED_IN" : "SIGNED_OUT", id ? { user: { id } } : null);
  return { fake, db, login };
}

function watch(db: RtdbDatabase, path: string, options: { onlyOnce?: boolean } = {}) {
  const values: unknown[] = [];
  const errors: Error[] = [];
  const off = onValue(ref(db, path), (snapshot) => values.push(snapshot.val()), (error) => errors.push(error), { onlyOnce: options.onlyOnce ?? false });
  return { values, errors, off };
}

/** 탭에 들어가 값을 받고 떠난다. */
async function visit(db: RtdbDatabase, path: string) {
  const view = watch(db, path);
  await vi.waitFor(() => expect(view.values).toHaveLength(1));
  await tick(5);
  view.off();
}

/** 응답을 붙잡은 채 다시 들어갔을 때 바로 보이는 값(없으면 []). */
async function shownAtOnce(db: RtdbDatabase, fake: FakeSupabase, path: string) {
  fake.hold();
  const view = watch(db, path);
  await tick(5);
  const shown = [...view.values];
  view.off();
  fake.release();
  await tick(5);
  return shown;
}

const P = "retreats/r/programs";

describe("떠난 값 남기기", () => {
  it("돌아오면 응답 전에 값이 오고, 뒤 확인이 같으면 다시 알리지 않는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: { x: 1 } } } });
    await visit(db, P);
    const before = fake.calls.length;
    fake.hold();
    const view = watch(db, P);
    await tick(5);
    expect(view.values).toEqual([{ x: 1 }]);
    fake.release();
    await tick(10);
    expect(view.values).toHaveLength(1);
    expect(fake.calls.length - before).toBe(1);
  });

  it("떠난 사이 남이 바꾼 경로는 옛 값을 보이지 않고, 안 바뀐 형제는 바로 보인다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: { x: 1, y: 1 } } } });
    await visit(db, P);
    fake.externalWrite({ [`${P}/x`]: 9 });
    await tick(5);
    fake.hold();
    const x = watch(db, `${P}/x`);
    const y = watch(db, `${P}/y`);
    await tick(5);
    expect(x.values).toEqual([]);
    expect(y.values).toEqual([1]);
    fake.release();
    await vi.waitFor(() => expect(x.values).toEqual([9]));
  });

  it("알림을 놓쳤어도 뒤 확인이 고친다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.data = { retreats: { r: { programs: 2 } } };
    const view = watch(db, P);
    await vi.waitFor(() => expect(view.values).toEqual([1, 2]));
  });

  it("확인이 오프라인으로 실패하면 남긴 값을 둔 채 다시 시도하고, 이어지면 새 값으로 고친다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.data = { retreats: { r: { programs: 2 } } };
    fake.online = false;
    const view = watch(db, P);
    await tick(30);
    expect(view.values).toEqual([1]);
    expect(view.errors).toEqual([]);
    fake.online = true;
    await vi.waitFor(() => expect(view.values).toEqual([1, 2]));
  });

  it("확인이 서버 오류로 실패하면 남긴 값을 계속 보이지 않고 onError 로 알린다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.brokenFunctions.add("rtdb_get");
    const view = watch(db, P);
    await vi.waitFor(() => expect(view.errors).toHaveLength(1));
    fake.brokenFunctions.clear();
    expect(await shownAtOnce(db, fake, P)).toEqual([]);
  });
});

describe("남긴 값을 쓰지 않는 때", () => {
  it("안전: get 은 떠난 뒤에도 확인 중에도 서버에 묻는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.data = { retreats: { r: { programs: 2 } } };
    expect((await get(ref(db, P))).val()).toBe(2);
    fake.data = { retreats: { r: { programs: 3 } } };
    watch(db, P);
    expect((await get(ref(db, P))).val()).toBe(3);
  });

  it("안전: 트랜잭션은 남긴 값이 아니라 서버 값에서 시작한다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.data = { retreats: { r: { programs: 10 } } };
    watch(db, P);
    const seen: unknown[] = [];
    await runTransaction(ref(db, P), (current) => { seen.push(current); return Number(current) + 1; });
    expect(seen).toEqual([10]);
    expect(fake.value(P)).toBe(11);
  });

  it("안전: 한 번만 받는 구독(onlyOnce)은 확인한 값을 받는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.data = { retreats: { r: { programs: 2 } } };
    const once = watch(db, P, { onlyOnce: true });
    const live = watch(db, P);
    await vi.waitFor(() => expect(live.values).toEqual([1, 2]));
    expect(once.values).toEqual([2]);
  });

  it("안전: 확인 중인 상위 구독이 먼저 끝나도 그 아래 onlyOnce 는 확인한 값을 받는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: { x: 1 } } } });
    await visit(db, P);
    fake.data = { retreats: { r: { programs: { x: 2 } } } };
    fake.hold();
    const parent = watch(db, P);
    const once = watch(db, `${P}/x`, { onlyOnce: true });
    parent.off();
    await tick(5);
    expect(once.values).toEqual([]);
    fake.release();
    await vi.waitFor(() => expect(once.values).toEqual([2]));
  });

  it("안전: 로그아웃·계정 교체면 그 자리에서 비운다", async () => {
    for (const next of ["user-b", null]) {
      const { fake, db, login } = await setup({ retreats: { r: { programs: 1 } } });
      await visit(db, P);
      login(next);
      // 같은 차례(타이머가 돌기 전)에 들어와도 보이지 않아야 한다.
      fake.hold();
      const view = watch(db, P);
      await Promise.resolve();
      await Promise.resolve();
      expect(view.values, String(next)).toEqual([]);
      view.off();
      fake.release();
      await tick(5);
    }
  });

  it("안전: 이전 계정이 보낸 읽기가 늦게 와도 버린다", async () => {
    const { fake, db, login } = await setup({ retreats: { r: { programs: "a 의 값" } } });
    await tick(5);
    fake.hold();
    const view = watch(db, P);
    await tick(5);
    expect(fake.heldCount).toBe(1);
    login("user-b");
    // 이전 계정의 응답만 먼저 돌려준다(가짜 서버는 돌려줄 때의 값을 읽는다).
    fake.releaseOnly("rtdb_get");
    await tick(0);
    expect(view.values).toEqual([]);
    fake.data = { retreats: { r: { programs: "b 의 값" } } };
    await tick(5);
    fake.release();
    await vi.waitFor(() => expect(view.values).toEqual(["b 의 값"]));
  });

  it("안전: 권한이 없어졌으면 onError 가 오고 남긴 값도 지운다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: { x: 1 } } } });
    await visit(db, P);
    fake.denyRead = () => true;
    // 하위 경로가 거부되면 그 경로를 담은 상위의 남긴 값도 믿지 않는다.
    await expect(get(ref(db, `${P}/x`))).rejects.toThrow();
    const view = watch(db, P);
    await vi.waitFor(() => expect(view.errors).toHaveLength(1));
    expect(view.values).toEqual([]);
  });

  it.each(["admins/u", "retreatAdmins/u/role", "iguardMembers/u", "iguardRoles/u"])("안전: 권한 명단(%s)이 바뀌면 전부 비운다", async (role) => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.externalWrite({ [role]: "x" });
    await tick(5);
    expect(await shownAtOnce(db, fake, P)).toEqual([]);
  });

  it.each(["changes", "broadcast"] as const)("안전: 알림 길 하나(%s)라도 내려가면 비우고, 내려간 동안에는 남기지 않는다", async (kind) => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1, rooms: 1 } } });
    await visit(db, P);
    fake.setChannelStatus(kind, "CHANNEL_ERROR");
    expect(await shownAtOnce(db, fake, P)).toEqual([]);
    await visit(db, "retreats/r/rooms");
    fake.setChannelStatus(kind, "SUBSCRIBED");
    await tick(5);
    expect(await shownAtOnce(db, fake, "retreats/r/rooms")).toEqual([]);
  });

  it("안전: 확인 중에 길이 끊겼다 붙었으면, 떠날 때 그 값을 다시 남기지 않는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.hold();
    const view = watch(db, P);
    await tick(5);
    fake.setChannelStatus("changes", "CHANNEL_ERROR");
    fake.data = { retreats: { r: { programs: 2 } } };
    fake.setChannelStatus("changes", "SUBSCRIBED");
    view.off();
    const again = watch(db, P);
    await tick(5);
    expect(again.values).toEqual([]);
    fake.release();
    await vi.waitFor(() => expect(again.values.at(-1)).toBe(2));
  });

  it("안전: 한 길이 내려간 동안 떠난 값은, 다시 붙기 전에도 바로 보이지 않는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    fake.setChannelStatus("broadcast", "CHANNEL_ERROR");
    await visit(db, P);
    expect(await shownAtOnce(db, fake, P)).toEqual([]);
  });

  it("안전: 하위 구독이 거부되면 그 경로를 담은 상위의 남긴 값도 버린다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: { x: 1, y: 1 } } } });
    await visit(db, P);
    fake.externalWrite({ [`${P}/x`]: 2 });
    await tick(5);
    fake.denyRead = (path) => path === `${P}/x`;
    const x = watch(db, `${P}/x`);
    await vi.waitFor(() => expect(x.errors).toHaveLength(1));
    expect(await shownAtOnce(db, fake, `${P}/y`)).toEqual([]);
  });

  it("안전: 민감한 경로는 떠나면 바로 버린다", async () => {
    const { fake, db } = await setup({ retreatsPrivate: { r: 1 }, retreatAdmins: { u: 1 } });
    for (const path of ["retreatsPrivate/r", "retreatAdmins"]) {
      await visit(db, path);
      expect(await shownAtOnce(db, fake, path), path).toEqual([]);
    }
  });

  it("안전: 경로 없는 알림이 오면 비운다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.emitChange(null);
    expect(await shownAtOnce(db, fake, P)).toEqual([]);
  });

  it("안전: 떠난 뒤 내가 저장한 값도 옛 값으로 보이지 않는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } });
    await visit(db, P);
    fake.autoNotify = false;
    await set(ref(db, P), 5);
    const view = watch(db, P);
    await vi.waitFor(() => expect(view.values).toEqual([5]));
  });

  it("안전: 저장 직후(다시 읽기 전)에 떠났다 돌아와도 저장 전 값이 보이지 않는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } }, { refreshDelayMs: 20 });
    fake.autoNotify = false;
    const view = watch(db, P);
    await vi.waitFor(() => expect(view.values).toEqual([1]));
    await tick(30);
    await set(ref(db, P), 5);
    view.off();
    const again = watch(db, P);
    await vi.waitFor(() => expect(again.values.length).toBeGreaterThan(0));
    await tick(40);
    expect(again.values).toEqual([5]);
  });

  it("안전: 시간이 지나면 버리고, 다시 들렀다 떠나도 확인 전이면 시한이 늘지 않는다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1 } } }, { holdMs: 60 });
    await visit(db, P);
    await tick(30);
    expect(await shownAtOnce(db, fake, P)).toEqual([1]);
    await tick(50);
    expect(await shownAtOnce(db, fake, P)).toEqual([]);
  });

  it("안전: 상한을 넘으면 오래된 것부터 버린다", async () => {
    const { fake, db } = await setup({ retreats: { r: { a: 1, b: 2, c: 3 } } }, { holdLimit: 2 });
    for (const key of ["a", "b", "c"]) await visit(db, `retreats/r/${key}`);
    expect(await shownAtOnce(db, fake, "retreats/r/a")).toEqual([]);
    expect(await shownAtOnce(db, fake, "retreats/r/c")).toEqual([3]);
  });
});

describe("남기지 않는 경로", () => {
  it.each([
    "retreatsPrivate/r/medicalLogs", "semestersPrivate/s/newFriendsPrivate", "financePrivate/x", "activityLogs/events",
    "admins/u", "attendanceAdmins/u", "retreatAdmins", "iguardMembers", "iguardRoles", "userRoles/u", "teacherClasses/u",
    "retreatPending", "iguardPending", "classes/2027", "attendance/2027", "teacherStaff/2027", "teacherPhones/2027", "trash/2027",
    "suggestions", "config/x", "brainstorm", "praiseOps/x",
    "retreats/r/syncMeta", "retreats/r/participantsBackups", "retreats/r/iguard/accessLock", "semesters/s/newFriends", "semesters/s/newFriends/f",
    "retreats/r/participants/k/phone", "", "newNode/x",
    "retreats/r/groups", "retreats/r/rooms", "retreats/r/autoAssignConfig", "retreats/r/roomAutoAssignConfig", "retreats/r/suppliesBudget", "retreats/r/medicinePresets",
  ])("안전: %s", (path) => expect(canHold(path)).toBe(false));

  it.each(["retreats", "retreats/r/participants", "retreats/r/programs/p", "retreats/r/iguard/posts", "semesters/s/teams", "prepMilestones", "events"])(
    "남긴다: %s", (path) => expect(canHold(path)).toBe(true));

  it("권한 명단의 상위·하위 경로를 모두 권한 변경으로 본다", () => {
    expect(changesRoles("")).toBe(true);
    expect(changesRoles("retreatAdmins/u/role")).toBe(true);
    expect(changesRoles("retreats/r/teachers")).toBe(false);
  });

  it("안전: 상위 구독에 딸려 온 민감한 값은 떼어 내고 그 자리를 알려 준다(빈 칸은 그대로 둔다)", () => {
    const node = { r: {
      name: "여름", participants: { k: { name: "가상", phone: "010", pPhone: "" } },
      participantsBackups: { b: 1 }, syncMeta: { raw: 1 }, iguard: { accessLock: { hash: "h" }, posts: { p: 1 } },
    } };
    const { node: kept, removed } = stripPrivate("retreats", node);
    expect(kept).toEqual({ r: { name: "여름", participants: { k: { name: "가상", pPhone: "" } }, iguard: { posts: { p: 1 } } } });
    expect(removed.sort()).toEqual(["retreats/r/iguard/accessLock", "retreats/r/participants/k/phone", "retreats/r/participantsBackups", "retreats/r/syncMeta"]);
  });

  it("안전: 상위를 떠난 뒤 민감한 하위·상위는 새로 읽고, 나머지 하위는 바로 보인다", async () => {
    const { fake, db } = await setup({ retreats: { r: { programs: 1, iguard: { accessLock: { hash: "h" } }, participants: { k: { name: "가상", phone: "010" } } } } });
    await visit(db, "retreats");
    expect(await shownAtOnce(db, fake, P)).toEqual([1]);
    expect(await shownAtOnce(db, fake, "retreats/r/iguard/accessLock")).toEqual([]);
    expect(await shownAtOnce(db, fake, "retreats/r/participants")).toEqual([]);
    expect(await shownAtOnce(db, fake, "retreats")).toEqual([]);
  });
});

describe("처음 읽기와 다시 읽기를 두 줄로", () => {
  it("앞 탭 읽기가 안 끝나도 새 탭 읽기가 바로 나간다", async () => {
    const { fake, db } = await setup({ retreats: { big: 1, small: 2 } });
    await tick(5);
    fake.hold();
    const big = watch(db, "retreats/big");
    await tick(5);
    big.off();
    watch(db, "retreats/small");
    await tick(5);
    expect(fake.heldCount).toBe(2);
    fake.release();
  });

  it("다시 읽기가 안 끝나도 새 탭 읽기가 먼저 끝나 보인다", async () => {
    const { fake, db } = await setup({ retreats: { a: { x: 1, y: 1 }, b: 2 } });
    const a = watch(db, "retreats/a");
    await vi.waitFor(() => expect(a.values).toHaveLength(1));
    await tick(5);
    fake.hold();
    fake.externalWrite({ "retreats/a/x": 2, "retreats/a/y": 2 });
    await vi.waitFor(() => expect(fake.heldCount).toBe(1));
    const b = watch(db, "retreats/b");
    await tick(5);
    fake.releaseOnly("rtdb_get");
    await vi.waitFor(() => expect(b.values).toEqual([2]));
    expect(a.values).toHaveLength(1);
    fake.release();
    await vi.waitFor(() => expect(a.values.at(-1)).toEqual({ x: 2, y: 2 }));
  });

  it("안전: 처음 읽기는 한꺼번에 세 개까지만 보낸다", async () => {
    const { fake, db } = await setup({ retreats: { a: 1, b: 2, c: 3, d: 4, e: 5 } });
    await tick(5);
    fake.hold();
    const views: Array<ReturnType<typeof watch>> = [];
    for (const key of ["a", "b", "c", "d", "e"]) {
      views.push(watch(db, `retreats/${key}`));
      await tick(3);
    }
    expect(fake.heldCount).toBe(3);
    fake.release();
    await vi.waitFor(() => expect(views.map((view) => view.values)).toEqual([[1], [2], [3], [4], [5]]));
  });

  it("안전: 방금 저장한 값이, 저장 전에 보낸 읽기가 늦게 와도 옛 값으로 돌아가지 않는다", async () => {
    // a 의 다시 읽기(저장 전 값)가 늦는 사이 b 의 처음 읽기(더 늦은 번호)가 먼저 끝나는 장면.
    const { fake, db } = await setup({ retreats: { a: { x: 1, y: 1, n: 0 }, b: 2 } });
    fake.autoNotify = false;
    const a = watch(db, "retreats/a");
    await vi.waitFor(() => expect(a.values).toHaveLength(1));
    await tick(5);
    const snapshots = lateReads(fake);
    fake.emitChange(["retreats/a/x", "retreats/a/n"]);
    await vi.waitFor(() => expect(snapshots.waiting()).toBe(1));
    await set(ref(db, "retreats/a/n"), 7);
    const b = watch(db, "retreats/b");
    await vi.waitFor(() => expect(b.values).toEqual([2]));
    await tick(10);
    expect(a.values.at(-1)).toMatchObject({ n: 7 });
    snapshots.release();
    await tick(20);
    expect(a.values.map((value) => (value as { n: number }).n)).toEqual([0, 7]);
    expect(fake.value("retreats/a/n")).toBe(7);
  });

  it("안전: 처음 읽기가 늦는 경로에 저장해도 저장 전 값이 잠깐 보이지 않는다", async () => {
    const { fake, db } = await setup({ retreats: { a: { n: 0, m: 0 }, b: { k: 1 } } });
    fake.autoNotify = false;
    const b = watch(db, "retreats/b");
    await vi.waitFor(() => expect(b.values).toHaveLength(1));
    await tick(5);
    const late = lateReads(fake, "rtdb_get");
    const a = watch(db, "retreats/a");
    await vi.waitFor(() => expect(late.waiting()).toBe(1));
    await set(ref(db, "retreats/a/n"), 7);
    // 다른 줄의 더 늦은 읽기 두 개가 먼저 끝난다.
    fake.externalWrite({ "retreats/b/k": 2, "retreats/b/j": 1 });
    fake.emitChange(["retreats/b/k", "retreats/b/j"]);
    await vi.waitFor(() => expect(b.values.at(-1)).toEqual({ k: 2, j: 1 }));
    late.release();
    await vi.waitFor(() => expect(a.values.length).toBeGreaterThan(0));
    await tick(20);
    expect(a.values).toEqual([{ n: 7, m: 0 }]);
  });

  it("안전: 첫 읽기가 늦는 사이 떠났다 돌아왔고 그 사이 값이 바뀌었으면 다시 읽는다", async () => {
    const { fake, db } = await setup({ retreats: { a: 1 } });
    await tick(5);
    const late = lateReads(fake, "rtdb_get");
    const first = watch(db, "retreats/a");
    await vi.waitFor(() => expect(late.waiting()).toBe(1));
    first.off();
    fake.externalWrite({ "retreats/a": 2 });
    await tick(5);
    const again = watch(db, "retreats/a");
    await tick(5);
    late.release();
    await vi.waitFor(() => expect(again.values.at(-1)).toBe(2));
  });

  it("안전: 겹치는 경로는 두 줄에서 함께 읽지 않는다", async () => {
    const { fake, db } = await setup({ retreats: { a: { x: 1, y: 1 } } });
    const a = watch(db, "retreats/a");
    await vi.waitFor(() => expect(a.values).toHaveLength(1));
    await tick(5);
    fake.hold();
    fake.emitChange(["retreats/a/x"]);
    await vi.waitFor(() => expect(fake.heldCount).toBe(1));
    const all = watch(db, "retreats");
    await tick(5);
    expect(fake.heldCount).toBe(1);
    fake.release();
    await vi.waitFor(() => expect(all.values).toEqual([{ a: { x: 1, y: 1 } }]));
  });

  it("계속 바뀌는 경로에서도 확인된 쓰기는 걷히고 남의 새 값이 보인다", async () => {
    const { fake, db } = await setup({ retreats: { a: { n: 0 } } });
    const a = watch(db, "retreats/a");
    await vi.waitFor(() => expect(a.values).toHaveLength(1));
    await tick(5);
    await update(ref(db, "retreats/a"), { n: 1 });
    for (let n = 2; n < 8; n += 1) {
      fake.externalWrite({ "retreats/a/n": n });
      await tick(1);
    }
    await vi.waitFor(() => expect(a.values.at(-1)).toEqual({ n: 7 }));
    const seen = a.values.map((value) => (value as { n: number }).n);
    expect(seen).toEqual([...seen].sort((x, y) => x - y));
  });
});

/** 읽기 응답을 "보낸 때의 값"으로 굳혀 첫 것만 붙잡는다(가짜 서버의 hold 는 돌려줄 때 값을 읽어 늦은 응답을 흉내 내지 못한다). */
function lateReads(fake: FakeSupabase, fn = "rtdb_get_many") {
  let resume: (() => void) | null = null;
  let caught = false;
  const original = fake.schema.bind(fake);
  fake.schema = (name: string) => ({
    rpc: (called: string, args: Record<string, unknown> = {}) => {
      const result = Promise.resolve(original(name).rpc(called, args));
      if (called !== fn || caught) return result as never;
      caught = true;
      const gate = new Promise<void>((resolve) => { resume = resolve; });
      return result.then(async (response) => { await gate; return response; }) as never;
    },
  });
  return { waiting: () => (resume ? 1 : 0), release: () => resume?.() };
}
