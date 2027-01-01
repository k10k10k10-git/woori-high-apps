import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
// 인증·역할 판정은 진짜 코드를 쓰고 Supabase 응답만 바꾼다.
const mocks = vi.hoisted(() => ({ verify: vi.fn(), get: vi.fn(), shallow: vi.fn(), values: {} as Record<string, unknown> }));
vi.mock("@/features/praise/server/supabaseAdmin", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/praise/server/supabaseAdmin")>(),
  getPraiseAdmin: () => ({ auth: { verifyAccessToken: mocks.verify }, database: { get: mocks.get, shallow: mocks.shallow } }),
}));
import { GET } from "./route";

const account = { uid: "me", email: null, name: null, supabaseId: "sb-1", anonymous: false, disabled: false };
const request = (authorization: string | null = "Bearer signed-token") =>
  new Request("https://example.test/api/semester-ids", { headers: authorization ? { authorization } : {} });
const tick = () => new Promise((done) => setTimeout(done, 0));
async function call(authorization?: string | null) {
  const response = await GET(request(authorization));
  const body = await response.json();
  return { status: response.status, code: body.code, ids: body.ids, response };
}
beforeEach(() => {
  vi.resetAllMocks(); mocks.values = {};
  mocks.verify.mockResolvedValue(account);
  mocks.get.mockImplementation(async (path: string) => mocks.values[path] ?? null);
  mocks.shallow.mockResolvedValue({ "2026-1": true, "2026-2": true, "2027-1": true });
});

describe("권한별 결과", () => {
  const ALL = ["2026-1", "2026-2", "2027-1"];
  it.each(["superAdmin", "pastor", "adminTeam", "leader", "staff", "praise", "barnabas"])("승인된 %s 계정에 ID만 제공한다", async (semesterRole) => {
    mocks.values["retreatAdmins/me"] = { semesterRole, retreatRole: "none" };
    const { status, ids, response } = await call();
    expect([status, ids]).toEqual([200, ALL]);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Authorization");
  });
  it.each<[string, Record<string, unknown>]>([
    ["통합관리자", { "admins/me": true }],
    ["방학 역할만 있는 이가드", { "iguardMembers/me": { semesterRole: "none", retreatRole: "iguardTeam" }, "iguardRoles/me": "staff" }],
  ])("%s 의 기존 학기 목록 조회를 유지한다", async (_label, values) => {
    mocks.values = values;
    expect(await call()).toMatchObject({ status: 200, ids: ALL });
  });
  it("플랫폼 역할 없는 담당 팀장은 허용된 학기 ID만 받는다", async () => {
    mocks.values["iguardMembers/me"] = { semesterRole: "none", retreatRole: "none", teamMemberships: { media: { role: "leader", active: true, semesters: { "2026-2": true } } } };
    expect(await call()).toMatchObject({ status: 200, ids: ["2026-2"] });
  });
  it.each<[string, Record<string, unknown>]>([
    ["원장에 없는 계정", {}],
    ["admins 값이 true 가 아닌 계정", { "admins/me": "true" }],
    ["역할 없는 팀원", { "iguardMembers/me": { semesterRole: "none", retreatRole: "none", teamMemberships: { media: { role: "staff", active: true } } } }],
    ["비활성 팀장", { "iguardMembers/me": { semesterRole: "none", retreatRole: "none", teamMemberships: { media: { role: "leader", active: false } } } }],
  ])("%s 은 403 이고 미리 읽은 ID를 응답에 싣지 않는다", async (_label, values) => {
    mocks.values = values;
    const { response, ...result } = await call();
    expect(result).toEqual({ status: 403, code: "forbidden", ids: undefined });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("실패와 순서", () => {
  it("토큰이 확인되지 않은 요청은 역할도 ID도 읽지 않는다", async () => {
    expect(await call(null)).toMatchObject({ status: 401, code: "unauthorized" });
    expect(mocks.verify).not.toHaveBeenCalled();
    mocks.verify.mockRejectedValueOnce({ code: "invalid_token" });
    expect(await call()).toMatchObject({ status: 401, code: "unauthorized" });
    mocks.verify.mockRejectedValueOnce({ code: "auth_unavailable" });
    expect(await call()).toMatchObject({ status: 503, code: "auth_unavailable" });
    for (const flags of [{ anonymous: true }, { disabled: true }, { uid: "bad/path" }]) {
      mocks.verify.mockResolvedValueOnce({ ...account, ...flags });
      expect(await call()).toMatchObject({ status: 401, code: "unauthorized" });
    }
    expect(mocks.get).not.toHaveBeenCalled(); expect(mocks.shallow).not.toHaveBeenCalled();
  });
  it("ID 조회도 함께 실패하면 전처럼 역할 조회·권한 오류를 먼저 알린다", async () => {
    mocks.shallow.mockRejectedValue(new Error("network"));
    expect(await call()).toMatchObject({ status: 403, code: "forbidden" });
    mocks.get.mockRejectedValue(new Error("network"));
    expect(await call()).toMatchObject({ status: 503, code: "roles_unavailable" });
  });
  it("조회 장애를 빈 학기 목록으로 표시하지 않는다", async () => {
    mocks.values["admins/me"] = true;
    mocks.shallow.mockRejectedValue(new Error("network"));
    expect(await call()).toMatchObject({ status: 503, code: "reference_unavailable", ids: undefined });
  });
  it("토큰 확인 뒤 역할과 ID를 함께 읽고, 권한을 확인하기 전에는 응답하지 않는다", async () => {
    let verified!: (value: unknown) => void;
    mocks.verify.mockReturnValue(new Promise((done) => { verified = done; }));
    const roles: ((value: unknown) => void)[] = [];
    mocks.get.mockImplementation(() => new Promise((done) => { roles.push(done); }));
    const answered = vi.fn();
    const pending = GET(request()).then((response) => { answered(); return response; });
    await tick();
    expect(mocks.get).not.toHaveBeenCalled(); expect(mocks.shallow).not.toHaveBeenCalled();
    verified(account); await tick();
    expect(mocks.get).toHaveBeenCalledTimes(4);
    expect(mocks.shallow).toHaveBeenCalledExactlyOnceWith("semesters");
    expect(answered).not.toHaveBeenCalled();
    roles.forEach((answer) => answer(null));
    expect((await pending).status).toBe(403);
  });
});
