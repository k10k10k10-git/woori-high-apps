import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  actor: { roles: { semester: "none", retreat: "fieldStaff" } },
  data: {} as Record<string, unknown>,
  homerooms: vi.fn<(year: number) => Promise<unknown>>(),
  reads: [] as string[],
}));
vi.mock("@/features/praise/server/httpAuth", () => ({
  authenticateWithPending: async (_request: Request, read: () => Promise<unknown>) => ({ actor: mocks.actor, pending: read() }),
}));
vi.mock("@/features/praise/server/supabaseAdmin", () => ({
  getPraiseAdmin: () => ({ database: { get: async (path: string) => { mocks.reads.push(path); return mocks.data[path] ?? null; } }, readRetreatHomeroomNames: mocks.homerooms }),
  PraiseRequestError: class PraiseRequestError extends Error {},
  praiseUnavailable: () => new Error("조회 오류"),
}));
import { rosterStudentsFromClasses } from "@/lib/rosterStudents";
import { GET } from "./route";

beforeEach(() => {
  mocks.actor.roles.retreat = "fieldStaff";
  mocks.reads = [];
  mocks.homerooms.mockReset().mockResolvedValue(null);
  mocks.data = {
    "retreats/camp/year": 2026,
    "retreats/camp/participants": { p1: { name: "참가자", bu: "1부", grade: 1, class: 1, studentId: "s1" } },
    "classes/2026": { "1-1-1": { students: { s1: { name: "참가자", phone: "111" }, s2: { name: "불참자", phone: "222" } } } },
  };
});

describe("수련회 현장 학생 API", () => {
  it("수련회 참가자만 연간 명단에서 반환한다", async () => {
    const response = await GET(new Request("https://example.test/api/retreat-students?retreatId=camp"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.students["1_s1"]).toMatchObject({ id: "1_s1", name: "참가자", num: 0, grade: 1, class: 1, buNum: 1 });
    expect(body.students["1_s1"].phone).toBe("");
    expect(body.students["1_s1"].birth).toBe("");
    expect(body.students["1_s2"]).toBeUndefined();
    expect(Object.keys(body.classes)).toEqual(["1-1-1"]);
    expect(body.classes["1-1-1"].students.s1).toEqual(body.students["1_s1"]);
  });
  it("수련회 역할이 없는 계정에는 학생 정보를 제공하지 않는다", async () => {
    mocks.actor.roles.retreat = "none";
    const response = await GET(new Request("https://example.test/api/retreat-students?retreatId=camp"));
    expect(await response.json()).toEqual({ students: {} });
    // 연도만 함께 읽고 학생 자료에는 손대지 않는다.
    expect(mocks.reads).toEqual(["retreats/camp/year"]);
  });
  it("경로로 쓸 수 없는 수련회 ID는 아무 것도 읽지 않는다", async () => {
    const response = await GET(new Request("https://example.test/api/retreat-students?retreatId=a%2Fb"));
    expect(await response.json()).toEqual({ students: {} });
    expect(mocks.reads).toEqual([]);
  });
  it.each(["adminTeam", "fieldStaff"])("2027년 공동 담임을 해당 반에 함께 반환한다 (%s)", async (role) => {
    mocks.actor.roles.retreat = role;
    mocks.data["retreats/camp/year"] = 2027;
    mocks.data["classes/2027"] = {
      "1-1-1": { teacher: "대표담임", students: { s1: { name: "참가자" } } },
      ...(role === "adminTeam" ? { "1-1-2": { teacher: "혼자담임", students: {} } } : {}),
    };
    mocks.homerooms.mockResolvedValue({ "1-1-1": ["대표담임", "공동담임"], "1-1-2": ["혼자담임"], "1-1-9": ["없는반", "없는반둘"] });
    const body = await (await GET(new Request("https://example.test/api/retreat-students?retreatId=camp"))).json();
    expect(mocks.homerooms).toHaveBeenCalledExactlyOnceWith(2027);
    expect(body.classes["1-1-1"]).toMatchObject({ teacher: "대표담임", teachers: ["대표담임", "공동담임"] });
    expect(body.classes["1-1-2"]?.teachers).toBeUndefined();
    expect(body.classes["1-1-9"]).toBeUndefined();
  });
  it("공동 담임을 읽지 못해도 명단과 대표 담임은 반환하고, 2026년은 조회하지 않는다", async () => {
    await GET(new Request("https://example.test/api/retreat-students?retreatId=camp"));
    expect(mocks.homerooms).not.toHaveBeenCalled();
    mocks.data["retreats/camp/year"] = 2027;
    mocks.data["classes/2027"] = { "1-1-1": { teacher: "대표담임", students: { s1: { name: "참가자" } } } };
    mocks.homerooms.mockRejectedValue(new Error("조회 실패"));
    const response = await GET(new Request("https://example.test/api/retreat-students?retreatId=camp"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.classes["1-1-1"]).toMatchObject({ teacher: "대표담임" });
    expect(body.homeroomsUnavailable).toBe(true);
  });
  const nodes = ["participants", "groups", "rooms", "cellColors", "partialAttendances"].map((field) => `retreats/camp/${field}`);
  it.each(["superAdmin", "pastor", "adminTeam"])("전체 명단 역할은 연도와 출석부만 읽는다 (%s)", async (role) => {
    mocks.actor.roles.retreat = role;
    const body = await (await GET(new Request("https://example.test/api/retreat-students?retreatId=camp"))).json();
    expect(mocks.reads).toEqual(["retreats/camp/year", "classes/2026"]);
    expect(Object.keys(body.students)).toEqual(["1_s1", "1_s2"]);
    expect(body.students["1_s2"].phone).toBe("222");
    expect(body.classes).toEqual(mocks.data["classes/2026"]);
  });
  it.each(["leader", "iguardTeam", "fieldStaff"])("제한된 역할은 행사 노드 다섯 개로 학생을 고른다 (%s)", async (role) => {
    mocks.actor.roles.retreat = role;
    const body = await (await GET(new Request("https://example.test/api/retreat-students?retreatId=camp&students=classes"))).json();
    expect(mocks.reads).toEqual(["retreats/camp/year", "classes/2026", ...nodes]);
    expect(Object.keys(body.students)).toEqual(["1_s1"]);
    expect(body.studentsInClasses).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/불참자|111|222/);
  });
  it("classes만 받겠다고 한 화면에는 명단을 한 번만 보내고, 거기서 만든 students는 옛 응답과 같다", async () => {
    mocks.actor.roles.retreat = "adminTeam";
    mocks.data["classes/2026"] = {
      "1-1-1": { teacher: "담임", students: { s1: { name: "참가자", id: " 77 ", phone: "111" }, s2: { name: "불참자" }, bad: { phone: "이름 없음" } } },
      "2-3-10": { students: { s1: { name: "다른 부", buNum: 9 } } },
      "1-1-2": { teacher: "학생 없는 반" }, other: { students: { x: { name: "반 아님" } } },
    };
    const old = await (await GET(new Request("https://example.test/api/retreat-students?retreatId=camp"))).json();
    const once = await (await GET(new Request("https://example.test/api/retreat-students?retreatId=camp&students=classes"))).json();
    expect(once).toEqual({ year: 2026, studentsInClasses: true, classes: old.classes });
    expect(rosterStudentsFromClasses(once.classes).students).toEqual(old.students);
    expect(Object.keys(old.students)).toEqual(["1_77", "1_s2", "2_s1"]);
  });
});
