import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as { uid: string } | null },
  listeners: [] as Array<(user: { uid: string } | null) => void>,
}));
vi.mock("./supabaseAuth", () => ({
  auth: mocks.auth,
  onAuthStateChanged: (_auth: unknown, listener: (user: { uid: string } | null) => void) => { mocks.listeners.push(listener); return () => {}; },
}));

let cache: typeof import("./accountWindowCache").accountWindowCache;
function signIn(uid: string | null) {
  mocks.auth.currentUser = uid ? { uid } : null;
  mocks.listeners.forEach((listener) => listener(mocks.auth.currentUser));
}

beforeEach(async () => {
  vi.resetModules();
  mocks.listeners.length = 0;
  vi.stubGlobal("window", {});
  mocks.auth.currentUser = { uid: "a" };
  cache = (await import("./accountWindowCache")).accountWindowCache;
});
afterEach(() => vi.unstubAllGlobals());

it("같은 계정은 같은 보관함을 다시 쓴다", () => {
  cache<string>("k")!.set("camp", "A가 본 명단");
  expect(cache<string>("k")!.get("camp")).toBe("A가 본 명단");
});

it("로그인 알림이 오기 전이라도 계정이 바뀌면 앞사람 값을 주지 않는다", () => {
  cache<string>("k")!.set("camp", "A가 본 명단");
  mocks.auth.currentUser = { uid: "b" };
  expect(cache<string>("k")!.size).toBe(0);
});

it("로그아웃하면 메모리에서 바로 버리고, 같은 사람이 돌아와도 남아 있지 않다", () => {
  cache<string>("k")!.set("camp", "A가 본 명단");
  signIn(null);
  expect((window as unknown as Record<string, unknown>).k).toBeUndefined();
  expect(cache("k")).toBeNull();
  signIn("a");
  expect(cache<string>("k")!.size).toBe(0);
});

it("계정이 바뀐 뒤 앞 화면이 늦게 저장해도 다음 사람의 보관함에 들어가지 않는다", () => {
  const before = cache<string>("k")!;
  signIn("b");
  before.set("camp", "A가 본 명단");
  expect(cache<string>("k")!.get("camp")).toBeUndefined();
});
