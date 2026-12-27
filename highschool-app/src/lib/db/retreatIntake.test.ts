import { beforeEach, describe, expect, it, vi } from "vitest";
import { formResponsesPath } from "@/features/retreatApplication/forms";
import { paths } from "@/lib/paths";
import { readRetreatIntakeRows } from "@/lib/retreatIntake";
import type { Student } from "@/lib/types";
import { linkRetreatIntake, saveRetreatIntakeIdentity } from "./retreatIntake";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  getParticipants: vi.fn(),
  transaction: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("@/lib/rtdb", () => ({ get: mocks.get, ref: (_db: unknown, path = "") => path }));
vi.mock("@/features/activityLog/write", () => ({
  auditedRunTransaction: mocks.transaction,
  auditedUpdate: mocks.update,
}));
vi.mock("./participants", () => ({ getParticipants: mocks.getParticipants }));

const retreatId = "retreat-1";
const formId = "aaaaaaaa-bbbb-4ccc-addd-eeeeeeeeeeee";
const responseId = "bbbbbbbb-cccc-4ddd-aeee-ffffffffffff";
const responsePath = `${formResponsesPath(retreatId, formId)}/${responseId}`;
const form = { title: "예시 수련회" };
const original = {
  name: "원본학생", gender: "여", studentPhone: "010-0000-0001", part: "1", grade: "2", classNo: "1",
  guardianPhone: "010-0000-0002", submittedAt: 1_785_000_000_000, encryptedInsurance: { ciphertext: "example" },
};
const student: Student = {
  id: "1_sample", name: "예시학생", num: 1, grade: 2, class: 1, buNum: 1,
  birth: "", phone: original.studentPhone, pPhone: original.guardianPhone, addr: "", photo: "", school: "",
};
const readRow = (value: unknown) => readRetreatIntakeRows({ [formId]: form }, { [formId]: { [responseId]: value } })[0];
const row = readRow(original);
const snap = (value: unknown) => ({ val: () => value });

describe("수련회 신청 접수 저장", () => {
  let stored: unknown;

  beforeEach(() => {
    vi.resetAllMocks();
    stored = original;
    mocks.get.mockResolvedValue(snap(form));
    mocks.getParticipants.mockResolvedValue({});
    mocks.transaction.mockImplementation(async (_path: string, update: (current: unknown) => unknown) => {
      const next = update(stored);
      if (next !== undefined) stored = next;
      return { committed: next !== undefined, snapshot: snap(stored) };
    });
    mocks.update.mockResolvedValue(undefined);
  });

  it("원본 응답과 보험 데이터를 보존하고 수정된 대조 정보만 저장한다", async () => {
    await saveRetreatIntakeIdentity(retreatId, row, {
      name: " 예시학생 ", phone: "01000000003", part: "2", grade: "3", classNo: "4",
    }, row.guardianPhone);
    expect(stored).toEqual({
      ...original,
      rosterIdentity: { name: "예시학생", phone: "010-0000-0003", part: "2", grade: "3", classNo: "4" },
    });
    expect(mocks.transaction).toHaveBeenCalledWith(responsePath, expect.any(Function), { applyLocally: false });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("응답이 없거나 수정됐으면 기존 접수 화면에서 덮어쓰지 않는다", async () => {
    stored = null;
    await expect(saveRetreatIntakeIdentity(retreatId, row, row.identity, row.guardianPhone)).rejects.toThrow("신청 정보가 변경");
    stored = { ...original, rosterIdentity: { ...row.identity, classNo: "2" } };
    await expect(linkRetreatIntake(retreatId, row, student)).rejects.toThrow("신청 정보가 변경");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("보호자 전화번호는 원본을 보존하며 수정하고 최신 값만 명단의 비공개 연락처에 반영한다", async () => {
    await expect(saveRetreatIntakeIdentity(retreatId, row, row.identity, "잘못된 번호")).rejects.toThrow("보호자 전화번호");
    await saveRetreatIntakeIdentity(retreatId, row, row.identity, "01000000005");
    expect(stored).toEqual({ ...original, rosterIdentity: { ...row.identity, guardianPhone: "010-0000-0005" } });
    await expect(saveRetreatIntakeIdentity(retreatId, row, row.identity, original.guardianPhone)).rejects.toThrow("신청 정보가 변경");
    await linkRetreatIntake(retreatId, readRow(stored), student);
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith("", expect.objectContaining({
      [`${paths.participantContact(retreatId, "online_1_sample")}/pPhone`]: "010-0000-0005",
    }));
  });

  it("누락된 보호자 번호는 기존 연락처를 보존하고 명시적으로 지운 번호만 제거한다", async () => {
    mocks.getParticipants.mockResolvedValue({ p_2: { studentId: student.id, pPhone: "010-0000-0005" } });
    const privatePath = `${paths.participantContact(retreatId, "p_2")}/pPhone`;
    const publicPath = `${paths.participant(retreatId, "p_2")}/pPhone`;
    stored = { ...original, guardianPhone: "" };
    await linkRetreatIntake(retreatId, readRow(stored), student);
    const [, firstPatch] = mocks.update.mock.calls[0];
    expect(Object.hasOwn(firstPatch, privatePath)).toBe(false);
    expect(Object.hasOwn(firstPatch, publicPath)).toBe(false);

    stored = original;
    await saveRetreatIntakeIdentity(retreatId, row, row.identity, "");
    const clearedRow = readRow(stored);
    await saveRetreatIntakeIdentity(retreatId, clearedRow, { ...row.identity, name: "예시학생" }, "");
    await linkRetreatIntake(retreatId, readRow(stored), student);
    expect(mocks.update).toHaveBeenNthCalledWith(2, "", expect.objectContaining({ [privatePath]: null, [publicPath]: null }));
  });

  it("신규 참가자를 학생별 한 키에 저장하고 연락처와 최종 연결을 한 번에 분리 갱신한다", async () => {
    await linkRetreatIntake(retreatId, row, student);
    const participantId = "online_1_sample";
    const publicPath = paths.participant(retreatId, participantId);
    const contactPath = paths.participantContact(retreatId, participantId);
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith("", {
      [`${publicPath}/name`]: original.name,
      [`${publicPath}/studentId`]: student.id,
      [`${publicPath}/gender`]: original.gender,
      [`${publicPath}/grade`]: student.grade,
      [`${publicPath}/class`]: student.class,
      [`${publicPath}/bu`]: "1부",
      [`${publicPath}/registeredAt`]: new Date(original.submittedAt).toISOString(),
      [`${contactPath}/phone`]: original.studentPhone,
      [`${contactPath}/pPhone`]: original.guardianPhone,
      [`${responsePath}/rosterLink`]: { participantId, studentId: student.id },
    });
  });

  it("기존 참가자 키와 운영 필드를 보존하고 확인한 학생의 반을 반영한다", async () => {
    mocks.getParticipants.mockResolvedValue({
      p_2: { studentId: student.id, grade: 1, extra: "운영 메모", registeredAt: "2026-01-01" },
      p_3: { studentId: "other" },
    });
    await linkRetreatIntake(retreatId, row, student);
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith("", {
      [`${paths.participant(retreatId, "p_2")}/name`]: original.name,
      [`${paths.participant(retreatId, "p_2")}/grade`]: student.grade,
      [`${paths.participant(retreatId, "p_2")}/class`]: student.class,
      [`${paths.participant(retreatId, "p_2")}/bu`]: `${student.buNum}부`,
      [`${paths.participantContact(retreatId, "p_2")}/phone`]: original.studentPhone,
      [`${paths.participantContact(retreatId, "p_2")}/pPhone`]: original.guardianPhone,
      [`${responsePath}/rosterLink`]: { participantId: "p_2", studentId: student.id },
    });
  });

  it("마무리 쓰기 실패 후에도 같은 학생으로 재시도하고 다른 학생은 거부한다", async () => {
    mocks.update.mockRejectedValueOnce(new Error("write failed"));
    await expect(linkRetreatIntake(retreatId, row, student)).rejects.toThrow("write failed");
    expect(stored).toMatchObject({ rosterLink: { studentId: student.id, pending: true } });
    await expect(linkRetreatIntake(retreatId, row, { ...student, id: "1_other" })).rejects.toThrow("다른 학생");
    expect(mocks.update).toHaveBeenCalledTimes(1);
    await linkRetreatIntake(retreatId, row, student);
    expect(mocks.update).toHaveBeenCalledTimes(2);
  });
});
