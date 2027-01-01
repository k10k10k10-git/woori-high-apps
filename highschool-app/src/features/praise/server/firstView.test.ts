import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PraiseActor, PraiseState, PraiseView } from "../types";
vi.mock("server-only", () => ({}));
const memory = vi.hoisted(() => ({ root: {} as Record<string, unknown>, reads: [] as string[], fail: "" }));
vi.mock("./supabaseAdmin", () => ({
  praiseUnavailable: (code: string) => Object.assign(new Error(code), { code }),
  getPraiseAdmin: () => ({ database: {
    get: async (path: string) => {
      memory.reads.push(path);
      if (memory.fail && path.includes(memory.fail)) throw new Error("network");
      const value = path.split("/").reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), memory.root);
      return value === undefined ? null : structuredClone(value);
    },
    transaction: async () => { throw new Error("조회는 쓰지 않는다"); },
  } }),
}));
import { createPraiseState } from "./commands";
import { readPraiseFirstView, readPraiseView } from "./service";

const manager: PraiseActor = { uid: "synthetic_manager", roles: { semester: "superAdmin", retreat: "none" }, teamMemberships: {} };
const member = (uid: string): PraiseActor => ({ uid, roles: { semester: "praise", retreat: "none" }, teamMemberships: { praise: { role: "staff", active: true } } });
const outsider: PraiseActor = { uid: "synthetic_outsider", roles: { semester: "none", retreat: "none" }, teamMemberships: {} };
const stamp = { revision: 1, updatedAt: 1000, updatedBy: manager.uid };
const meetings = ["m_20260905", "m_20260912"];

function seed(): PraiseState {
  const s = createPraiseState({ operationId: "create", workspace: { id: "synthetic", name: "합성 학기", startDate: "2026-09-05", endDate: "2026-09-12", semesterId: "2026-2", teamId: "praise" } }, manager, 1000);
  s.meta.mode = "live"; s.meta.activeGroupVersionId = "group";
  s.meetings.m_20260905.linkedSessionId = "session";
  for (const id of ["student", "other"]) s.people[id] = { ...stamp, id, kind: "STUDENT", name: `합성 ${id}`, grade: 1, gender: "FEMALE", department: "FIRST", team: "SINGER", active: true, isStudentLeader: false, singerCapable: true, groupStaffCapable: false, preferredService: "BOTH", excludeFromAutoSinger: false, rosterLink: { applicationKey: `1_${id}`, personId: `person_student_${id}`, year: "2026", classKey: "1-1-1", studentId: id } };
  for (const id of ["staff", "editor"]) s.people[id] = { ...s.people.student, id, kind: "STAFF", name: `합성 ${id}`, rosterLink: undefined, groupStaffCapable: true };
  s.groupVersions.group = { id: "group", number: 1, kind: "CONFIRMED", createdAt: 1000, createdBy: manager.uid, seed: 1, settings: s.policy.grouping, rules: [], groups: [{ id: "g", name: "합성 1조", studentIds: ["student"], staffIds: ["staff"] }, { id: "g2", name: "합성 2조", studentIds: ["other"], staffIds: ["editor"] }], warnings: [], acknowledgedWarnings: true };
  s.groupVersions.draft = { ...s.groupVersions.group, id: "draft", number: 2, kind: "AUTO_DRAFT" };
  for (const meeting of meetings) {
    s.attendance[meeting] = Object.fromEntries(["student", "other"].map((id) => [id, { ...stamp, status: "ABSENT" as const, groupVersionId: "group" }]));
    s.availability[meeting] = Object.fromEntries(["staff", "editor"].map((id) => [id, { ...stamp, present: true, role: "SINGER" as const }]));
  }
  s.access.synthetic_staff = { ...stamp, uid: "synthetic_staff", staffId: "staff", role: "groupStaff", active: true };
  s.access.synthetic_editor = { ...stamp, uid: "synthetic_editor", staffId: "editor", role: "editor", active: true };
  memory.root = { praiseOps: { synthetic: JSON.parse(JSON.stringify(s)) }, semesters: { "2026-2": {
    meta: { title: "합성 학기" }, teams: { praise: { name: "합성 찬양" } }, sessions: { session: { date: "2026-09-05" } },
    applications: Object.fromEntries(["student", "other"].map((id) => [`1_${id}`, { id: `1_${id}`, studentId: id, personId: `person_student_${id}`, bu: "1부", name: "합성 학생", grade: 1, class: 1, trainingClassId: "class", choice1: "praise", teamId: "praise", status: "배치", createdAt: "2026-09-01" }])),
    attendance: { team: { session: { "1_student": { s: "출석" } } } },
  } } };
  return s;
}
const withoutLater = (view: PraiseView) => ({ ...view, stages: [], audit: [], inputRevisions: {}, partial: true });
beforeEach(() => { seed(); memory.reads = []; memory.fail = ""; });

describe("찬양팀 첫 화면용 조회", () => {
  it.each([["관리자", manager], ["조 담당", member("synthetic_staff")], ["편성 담당", member("synthetic_editor")], ["연결 없는 팀원", member("synthetic_observer")]])("%s에게 전체 조회와 같은 범위·같은 값을 준다", async (_name, actor) => {
    for (const meeting of [...meetings, "", "없는회차"]) {
      const first = await readPraiseFirstView(actor, "synthetic", meeting);
      expect(first).toEqual(withoutLater(await readPraiseView(actor, "synthetic", meeting)));
    }
  });
  it("등단표·감사·영수증·정책과 다른 회차의 출결은 읽지 않는다", async () => {
    await readPraiseFirstView(manager, "synthetic", "m_20260905");
    const own = memory.reads.filter((path) => path.startsWith("praiseOps/")).map((path) => path.replace("praiseOps/synthetic/", "")).sort();
    expect(own).toEqual(["access", "attendance/m_20260905", "availability/m_20260905", "groupVersions", "guides/m_20260905", "meetings", "meta", "people", "schemaVersion"]);
  });
  it("찬양팀 권한이 없으면 원장을 읽기 전에 거절하고, 학기 권한이 없으면 출결을 읽기 전에 거절한다", async () => {
    await expect(readPraiseFirstView(outsider, "synthetic", "")).rejects.toMatchObject({ status: 403 });
    expect(memory.reads).toEqual([]);
    const otherSemester: PraiseActor = { ...member("synthetic_staff"), roles: { semester: "none", retreat: "none" }, teamMemberships: { praise: { role: "staff", active: true, semesters: { "2025-1": true } } } };
    await expect(readPraiseView(otherSemester, "synthetic", "")).rejects.toMatchObject({ status: 403 });
    memory.reads = [];
    await expect(readPraiseFirstView(otherSemester, "synthetic", "")).rejects.toMatchObject({ status: 403 });
    expect(memory.reads.some((path) => /attendance|availability|semesters/.test(path))).toBe(false);
  });
  it("없는 운영 공간은 404, 읽기 실패는 연결 오류로 알린다", async () => {
    await expect(readPraiseFirstView(manager, "missing", "")).rejects.toMatchObject({ status: 404 });
    memory.fail = "/people";
    await expect(readPraiseFirstView(manager, "synthetic", "")).rejects.toMatchObject({ code: "workspace_read_unavailable" });
  });
});
