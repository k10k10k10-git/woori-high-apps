import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PraiseActor, PraiseStageVersion, PraiseState, PraiseView } from "../types";
vi.mock("server-only", () => ({}));
const memory = vi.hoisted(() => ({ root: {} as Record<string, unknown>, reads: [] as string[], fail: "", cache: new Map<string, string>() }));
vi.mock("next/cache", () => ({ unstable_cache: (load: () => Promise<unknown>, parts: string[]) => async () => {
  const key = parts.join("|");
  if (!memory.cache.has(key)) memory.cache.set(key, JSON.stringify(await load()));
  return JSON.parse(memory.cache.get(key)!);
} }));
vi.mock("./supabaseAdmin", () => ({
  praiseUnavailable: (code: string) => Object.assign(new Error(code), { code }),
  getPraiseAdmin: () => ({ database: {
    get: async (path: string) => {
      memory.reads.push(path);
      if (memory.fail && path.includes(memory.fail)) throw new Error("network");
      const value = path.split("/").reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), memory.root);
      return value === undefined ? null : structuredClone(value);
    },
    shallow: async (path: string) => {
      memory.reads.push(`${path}?keys`);
      if (memory.fail && path.includes(memory.fail)) throw new Error("network");
      const value = path.split("/").reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), memory.root);
      return value && Object.keys(value).length ? Object.fromEntries(Object.keys(value).map((key) => [key, true])) : null;
    },
    transaction: async () => { throw new Error("조회는 쓰지 않는다"); },
  } }),
}));
import { createPraiseState } from "./commands";
let readPraiseStageHistory: typeof import("./service").readPraiseStageHistory, readPraiseFirstView: typeof import("./service").readPraiseFirstView, readPraiseView: typeof import("./service").readPraiseView;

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
  const stage = (id: string, meeting: string, number: number, kind: PraiseStageVersion["kind"], createdAt: number): PraiseStageVersion => ({
    id, meetingId: meeting, number, kind, createdAt, createdBy: manager.uid, inputRevision: "past", worshipDate: s.meetings[meeting].worshipDate,
    config: { ...s.policy.stage, leaderType: "STAFF", leaderId: "staff", staffOnly: false }, leaderName: "합성 staff", overrides: [], candidates: [], warnings: ["합성 경고"], acknowledgedWarnings: true,
    services: [{ department: "FIRST", assignments: [] }] as unknown as PraiseStageVersion["services"],
  });
  for (const version of [stage("v_past", "m_20260905", 1, "CONFIRMED", 100), stage("v_past_draft", "m_20260905", 2, "AUTO_DRAFT", 200), stage("v_now", "m_20260912", 1, "CONFIRMED", 300), stage("v_now_draft", "m_20260912", 2, "MANUAL_DRAFT", 400)]) s.stageVersions[version.id] = version;
  memory.root = { praiseOps: { synthetic: JSON.parse(JSON.stringify(s)) }, semesters: { "2026-2": {
    meta: { title: "합성 학기" }, teams: { praise: { name: "합성 찬양" } }, sessions: { session: { date: "2026-09-05" } },
    applications: Object.fromEntries(["student", "other"].map((id) => [`1_${id}`, { id: `1_${id}`, studentId: id, personId: `person_student_${id}`, bu: "1부", name: "합성 학생", grade: 1, class: 1, trainingClassId: "class", choice1: "praise", teamId: "praise", status: "배치", createdAt: "2026-09-01" }])),
    attendance: { team: { session: { "1_student": { s: "출석" } } } },
  } } };
  return s;
}
const withoutLater = (view: PraiseView) => ({ ...view, stages: [], audit: [], inputRevisions: {}, partial: true });
beforeEach(async () => { seed(); memory.reads = []; memory.fail = ""; memory.cache.clear(); vi.resetModules(); ({ readPraiseFirstView, readPraiseStageHistory, readPraiseView } = await import("./service")); });

describe("찬양팀 첫 화면용 조회", () => {
  it.each([["관리자", manager], ["조 담당", member("synthetic_staff")], ["편성 담당", member("synthetic_editor")], ["연결 없는 팀원", member("synthetic_observer")]])("목차가 없으면 %s에게 등단표만 빼고 전체 조회와 같은 범위·같은 값을 준다", async (_name, actor) => {
    for (const meeting of [...meetings, "", "없는회차"]) {
      memory.cache.clear();
      const first = await readPraiseFirstView(actor, "synthetic", meeting);
      expect(first).toEqual(withoutLater(await readPraiseView(actor, "synthetic", meeting)));
    }
  });
  it("등단표 본문·감사·영수증과 다른 회차의 출결은 읽지 않는다", async () => {
    await readPraiseFirstView(manager, "synthetic", "m_20260905");
    const own = memory.reads.filter((path) => path.startsWith("praiseOps/")).map((path) => path.replace("praiseOps/synthetic/", "")).sort();
    expect(own).toEqual(["access", "attendance/m_20260905", "availability/m_20260905", "groupVersions", "guides/m_20260905", "meetings", "meta", "people", "policy", "schemaVersion", "stageVersions?keys"]);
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
  it.each([["관리자", manager], ["조 담당", member("synthetic_staff")], ["편성 담당", member("synthetic_editor")], ["연결 없는 팀원", member("synthetic_observer")]])("전체를 한 번 읽은 뒤에는 %s에게 이 회차 등단표와 기준값까지 전체 조회와 같게 준다", async (_name, actor) => {
    for (const meeting of [...meetings, "", "없는회차"]) {
      const whole = await readPraiseView(actor, "synthetic", meeting);
      expect(await readPraiseFirstView(actor, "synthetic", meeting)).toEqual({ ...whole, audit: [], partial: true, stagesReady: true });
    }
  });
  it("등단표 본문은 고른 회차 것만 읽고, 목차에는 이름·배정을 남기지 않는다", async () => {
    await readPraiseView(manager, "synthetic", "m_20260912"); memory.reads = [];
    await readPraiseFirstView(manager, "synthetic", "m_20260912");
    expect(memory.reads.filter((path) => path.includes("stageVersions")).sort()).toEqual(["praiseOps/synthetic/stageVersions/v_now", "praiseOps/synthetic/stageVersions/v_now_draft", "praiseOps/synthetic/stageVersions?keys"]);
    const [entry] = JSON.parse([...memory.cache.values()][0]);
    expect(Object.keys(entry).sort()).toEqual(["createdAt", "id", "kind", "meetingId", "worshipDate"]);
  });
  it("새 등단표가 저장되면 옛 목차를 쓰지 않고, 읽기에 실패해도 나머지 첫 화면은 보여 준다", async () => {
    await readPraiseView(manager, "synthetic", "m_20260912");
    const saved = (memory.root.praiseOps as Record<string, PraiseState>).synthetic.stageVersions;
    memory.fail = "stageVersions/v_now";
    expect(await readPraiseFirstView(manager, "synthetic", "m_20260912")).toMatchObject({ stages: [], inputRevisions: {}, partial: true });
    memory.fail = "";
    saved.v_new = { ...saved.v_now, id: "v_new", number: 3, createdAt: 500 };
    const stale = await readPraiseFirstView(manager, "synthetic", "m_20260912");
    expect(stale.stagesReady).toBeUndefined(); expect(stale.stages).toEqual([]);
    await readPraiseView(manager, "synthetic", "m_20260912");
    expect((await readPraiseFirstView(manager, "synthetic", "m_20260912")).stages.map((version) => version.id)).toEqual(["v_new", "v_now_draft", "v_now"]);
  });
  it.each([["관리자", manager], ["조 담당", member("synthetic_staff")], ["편성 담당", member("synthetic_editor")], ["연결 없는 팀원", member("synthetic_observer")]])("한 회차 응답은 %s에게 담은 회차를 알리고 등단 기본값을 전체 조회와 같게 준다", async (_name, actor) => {
    const whole = await readPraiseView(actor, "synthetic");
    expect(whole.scopeMeetingId).toBeUndefined();
    for (const [asked, meeting] of [["m_20260905", "m_20260905"], ["", "m_20260912"]]) {
      const view = await readPraiseFirstView(actor, "synthetic", asked);
      expect(view.scopeMeetingId).toBe(meeting); expect(view.policy).toEqual(whole.policy);
      expect((await readPraiseView(actor, "synthetic", asked)).stages).toEqual(whole.stages.filter((stage) => stage.meetingId === meeting));
    }
  });
  it.each([["관리자", manager], ["조 담당", member("synthetic_staff")], ["편성 담당", member("synthetic_editor")], ["연결 없는 팀원", member("synthetic_observer")]])("과거 이력은 %s에게 전체 조회의 확정본과 같은 값을 주고 출결·감사는 읽지 않는다", async (_name, actor) => {
    const whole = await readPraiseView(actor, "synthetic"); memory.reads = [];
    expect(await readPraiseStageHistory(actor, "synthetic")).toEqual({ stages: whole.stages.filter((stage) => stage.kind === "CONFIRMED") });
    expect(memory.reads.some((path) => /attendance|availability|audit|operations|semesters|synthetic$/.test(path))).toBe(false);
  });
  it("과거 이력도 권한이 없으면 거절하고, 읽은 뒤에는 목차를 남긴다", async () => {
    await expect(readPraiseStageHistory(outsider, "synthetic")).rejects.toMatchObject({ status: 403 });
    expect(memory.reads).toEqual([]);
    const otherSemester: PraiseActor = { ...member("synthetic_staff"), roles: { semester: "none", retreat: "none" }, teamMemberships: { praise: { role: "staff", active: true, semesters: { "2025-1": true } } } };
    await expect(readPraiseStageHistory(otherSemester, "synthetic")).rejects.toMatchObject({ status: 403 });
    await expect(readPraiseStageHistory(manager, "missing")).rejects.toMatchObject({ status: 404 });
    await readPraiseStageHistory(manager, "synthetic");
    expect((await readPraiseFirstView(manager, "synthetic", "")).stagesReady).toBe(true);
  });
  it("없는 운영 공간은 404, 읽기 실패는 연결 오류로 알린다", async () => {
    await expect(readPraiseFirstView(manager, "missing", "")).rejects.toMatchObject({ status: 404 });
    memory.fail = "/people";
    await expect(readPraiseFirstView(manager, "synthetic", "")).rejects.toMatchObject({ code: "workspace_read_unavailable" });
  });
});
