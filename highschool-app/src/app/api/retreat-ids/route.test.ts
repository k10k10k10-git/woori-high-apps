import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ verify: vi.fn(), get: vi.fn(), shallow: vi.fn(), ledger: {} as Record<string, unknown> }));
vi.mock("@/features/praise/server/supabaseAdmin", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/praise/server/supabaseAdmin")>(),
  getPraiseAdmin: () => ({ auth: { verifyAccessToken: mocks.verify }, database: { get: mocks.get, shallow: mocks.shallow } }),
}));
import { GET } from "./route";

const call = (token: string | null = "Bearer signed-token") =>
  GET(new Request("https://example.test/api/retreat-ids", { headers: token ? { authorization: token } : {} }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.ledger = {};
  mocks.verify.mockResolvedValue({ uid: "me", name: null, email: null, supabaseId: "sb", anonymous: false, disabled: false });
  mocks.get.mockImplementation(async (path: string) => mocks.ledger[path] ?? null);
  mocks.shallow.mockResolvedValue({ "-Retreat_1": true, "옛 수련회": true });
});

it("판정의 원천인 retreats 읽기 규칙이 그대로다(바뀌면 canAccountReadRetreats도 함께 고친다)", () => {
  const rules = JSON.parse(readFileSync(resolve(process.cwd(), "../attendance-app/database.rules.json"), "utf8")).rules;
  expect(rules.retreats[".read"]).toBe("auth != null && (root.child('admins').child(auth.uid).val() === true || root.child('retreatAdmins').child(auth.uid).val() != null || root.child('iguardMembers').child(auth.uid).val() != null)");
});

it.each([
  ["통합관리자", { "admins/me": true }],
  ["행정 계열", { "retreatAdmins/me": { role: "pastor" } }],
  ["역할이 모두 none인 행정 기록", { "retreatAdmins/me": { semesterRole: "none", retreatRole: "none" } }],
  ["이가드 구성원", { "iguardMembers/me": { retreatRole: "fieldStaff" } }],
  ["학기 역할만 있는 사역팀", { "iguardMembers/me": { semesterRole: "praise", retreatRole: "none" } }],
  ["객체가 아닌 옛 기록", { "iguardMembers/me": true }],
])("규칙이 허용하는 %s에게 ID만 준다", async (_label, ledger) => {
  mocks.ledger = ledger;
  const response = await call();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ids: ["-Retreat_1", "옛 수련회"] });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.shallow).toHaveBeenCalledExactlyOnceWith("retreats");
  expect(mocks.get.mock.calls.some(([path]) => String(path).startsWith("retreats"))).toBe(false);
});

it.each([
  ["기록 없는 계정", {}],
  ["admins 값이 true가 아닌 계정", { "admins/me": "true" }],
  ["현장 역할 표식만 남은 계정", { "iguardRoles/me": "team" }],
  ["다른 사람의 기록만 있는 계정", { "retreatAdmins/other": { role: "pastor" } }],
])("규칙이 거절하는 %s에게는 ID를 담지 않고 403을 준다", async (_label, ledger) => {
  mocks.ledger = ledger;
  const response = await call();
  expect(response.status).toBe(403);
  const text = await response.text();
  expect(JSON.parse(text)).not.toHaveProperty("ids");
  // 판정과 함께 읽기 시작한 ID는 거절된 응답 어디에도 없어야 한다.
  expect(text).not.toContain("-Retreat_1");
});

it("권한 판정과 ID 읽기를 함께 시작하고, 거절이면 ID 읽기가 실패해도 403이다", async () => {
  let release!: () => void;
  const gate = new Promise<void>((done) => { release = done; });
  mocks.get.mockImplementation(async () => { await gate; return null; });
  mocks.shallow.mockRejectedValue(new Error("private"));
  const response = call();
  await vi.waitFor(() => expect(mocks.shallow).toHaveBeenCalledOnce());
  release();
  expect((await response).status).toBe(403);
});

it("로그인 토큰이 없거나 무효면 401이다", async () => {
  expect((await call(null)).status).toBe(401);
  mocks.verify.mockRejectedValue({ code: "invalid_token" });
  expect((await call()).status).toBe(401);
  expect(mocks.shallow).not.toHaveBeenCalled();
});

it("수련회가 없으면 빈 목록, 조회 장애면 503으로 구분한다", async () => {
  mocks.ledger = { "admins/me": true };
  mocks.shallow.mockResolvedValueOnce(null);
  expect(await (await call()).json()).toEqual({ ids: [] });
  mocks.shallow.mockRejectedValueOnce(new Error("private"));
  const response = await call();
  expect(response.status).toBe(503);
  expect(await response.json()).not.toHaveProperty("ids");
});
