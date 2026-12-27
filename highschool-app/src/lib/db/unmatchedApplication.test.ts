import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  update: vi.fn(),
  students: vi.fn(),
}));
vi.mock("../firebase", () => ({ db: {} }));
vi.mock("@/lib/rtdb", () => ({
  ref: (_db: unknown, path?: string) => path,
  get: async (path: string) => ({
    exists: () => mock.data.has(path),
    val: () => mock.data.get(path) ?? null,
  }),
}));
vi.mock("@/features/activityLog/write", () => ({ auditedUpdate: mock.update }));
vi.mock("./students", () => ({ getRetreatStudentsByYear: mock.students }));

import { getUnmatchedApplicationEdit, saveUnmatchedApplicationEdit } from "./unmatchedApplication";

const formId = "348714d2-ebfb-454c-b641-5f80ffe68fde";
const responseId = "348714d2-ebfb-454c-b641-5f80ffe68fdf";
const otherId = "348714d2-ebfb-454c-b641-5f80ffe68fdd";
const form = `retreatsPrivate/camp/applicationForms/${formId}`;
const sheet = `retreatsPrivate/camp/applicationResponses/${formId}`;
const roster = "retreats/camp/participants/p_0";
const contacts = "retreatsPrivate/camp/participantContacts/p_0";
const original = {
  name: "가상학생", gender: "여", part: "1", grade: "2", classNo: "3",
  studentPhone: "010-0000-0001", guardianPhone: "010-0000-0002",
};
const answer = {
  ...original, submittedAt: Date.UTC(2026, 11, 24, 15, 30),
  consent: true, insurance: "yes", notes: "가상 메모", encryptedInsurance: { ciphertext: "가상 암호문" },
};
const participant = { name: original.name, gender: "여", bu: "1부", grade: 2, class: 3, registeredAt: "2026. 12. 25 오전 12:30:00", extra: "기존 특이사항" };
const link = { formId, responseId };

beforeEach(() => {
  mock.update.mockReset();
  mock.students.mockReset().mockResolvedValue({});
  mock.data.clear();
  mock.data.set(form, { title: "가상 신청서", open: false });
  mock.data.set(sheet, { [responseId]: answer });
  mock.data.set(`${sheet}/${responseId}`, answer);
  mock.data.set(roster, participant);
  mock.data.set("retreats/camp/participants", { p_0: participant });
  mock.data.set(contacts, { phone: original.studentPhone, pPhone: original.guardianPhone });
});

it("기존 미매칭 명단에서 원본을 찾아 응답과 명단과 비공개 연락처를 한 번에 갱신한다", async () => {
  mock.students.mockResolvedValue({
    student: { id: "student", name: original.name, buNum: 1, grade: 2, class: 4, phone: "01000000001" },
    homonym: { id: "homonym", name: original.name, buNum: 1, grade: 2, class: 4, phone: "" },
  });
  const edit = await getUnmatchedApplicationEdit("camp", "p_0", formId);
  expect(edit).toMatchObject({ responseId, original });
  const updated = { ...edit.original, classNo: "4", guardianPhone: "01000000003" };
  await expect(saveUnmatchedApplicationEdit("camp", 2026, edit, updated)).resolves.toBe(true);
  expect(mock.update).toHaveBeenCalledOnce();
  const patch = mock.update.mock.calls[0][1];
  expect(patch).toMatchObject({
    [`${sheet}/${responseId}/classNo`]: "4",
    [`${sheet}/${responseId}/guardianPhone`]: "010-0000-0003",
    [`${roster}/class`]: 4,
    [`${roster}/studentId`]: "student",
    [`${contacts}/applicationResponse`]: link,
    [`${contacts}/pPhone`]: "010-0000-0003",
  });
  expect(Object.keys(patch).some(path => /extra|insurance|consent|notes|submittedAt|encryptedInsurance/i.test(path))).toBe(false);
  expect(Object.keys(patch).some(path => path.startsWith(roster) && /phone|applicationResponse/i.test(path))).toBe(false);
});

it("동일한 원본 후보가 둘이면 저장을 막고 원본 ID가 있으면 지정된 행만 수정한다", async () => {
  mock.data.set(sheet, { [responseId]: answer, [otherId]: answer });
  mock.data.set(`${sheet}/${otherId}`, answer);
  await expect(getUnmatchedApplicationEdit("camp", "p_0", formId)).rejects.toThrow("특정할 수 없습니다");
  expect(mock.update).not.toHaveBeenCalled();

  mock.data.set(contacts, { applicationResponse: { formId, responseId: otherId } });
  const edit = await getUnmatchedApplicationEdit("camp", "p_0", formId);
  expect(edit.responseId).toBe(otherId);
  await expect(saveUnmatchedApplicationEdit("camp", 2026, edit, { ...edit.original, name: "수정학생" })).resolves.toBe(false);
  const patch = mock.update.mock.calls[0][1];
  expect(patch[`${sheet}/${otherId}/name`]).toBe("수정학생");
  expect(patch[`${sheet}/${responseId}/name`]).toBeUndefined();
});

it("수정 창을 연 뒤 원본 또는 참가자 키의 학생이 바뀌면 저장하지 않는다", async () => {
  mock.data.set(contacts, { applicationResponse: link });
  const edit = await getUnmatchedApplicationEdit("camp", "p_0", formId);
  mock.data.set(`${sheet}/${responseId}`, { ...answer, guardianPhone: "010-0000-0003" });
  await expect(saveUnmatchedApplicationEdit("camp", 2026, edit, { ...edit.original, name: "수정학생" })).rejects.toThrow("변경됐습니다");
  mock.data.set(`${sheet}/${responseId}`, answer);
  mock.data.set(roster, { ...participant, name: "다른학생" });
  await expect(saveUnmatchedApplicationEdit("camp", 2026, edit, { ...edit.original, name: "수정학생" })).rejects.toThrow("변경됐습니다");
  expect(mock.update).not.toHaveBeenCalled();
});
