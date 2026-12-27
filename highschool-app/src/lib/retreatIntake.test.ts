import { describe, expect, it } from "vitest";
import { matchRetreatIntake, normalizeRetreatIntakeGuardianPhone, normalizeRetreatIntakeIdentity, readRetreatIntakeParticipantIds, readRetreatIntakeRows, retreatIntakeDifferences } from "./retreatIntake";
import type { Student } from "./types";

const identity = { name: "김민지", phone: "010-0000-0000", part: "1", grade: "2", classNo: "3" };
const rosterStudent: Student = {
  name: identity.name, phone: identity.phone, id: "1_student", num: 1, buNum: 1, grade: 2, class: 3,
  pPhone: "010-1111-1111", birth: "", addr: "", photo: "", school: "",
};

describe("수련회 신청 학생 대조", () => {
  it("이름과 소속 반, 학생 전화번호가 모두 같은 학생이 한 명일 때만 우선 선택한다", () => {
    const exact = { ...rosterStudent, name: "201김민지A", phone: "+82 10-0000-0000" };
    const sameName = { ...rosterStudent, id: "2_student", phone: "010-2222-2222" };
    expect(matchRetreatIntake(identity, { exact, sameName })).toEqual({ student: exact, candidates: [exact, sameName], comparison: exact });
    expect(matchRetreatIntake(identity, { exact, duplicate: { ...sameName, phone: identity.phone } }))
      .toMatchObject({ student: null, comparison: null });
    expect(matchRetreatIntake({ ...identity, classNo: "4" }, { exact }))
      .toEqual({ student: null, candidates: [exact], comparison: exact });
    expect(retreatIntakeDifferences({ ...identity, classNo: "4" }, exact)).toEqual(["소속 반"]);
  });

  it("일부 정보가 다르거나 학생 원장에 연락처가 없으면 검토 후보로만 제시한다", () => {
    const typo = { ...rosterStudent, name: "김민희" };
    const noContact = { ...rosterStudent, id: "2_no_contact", phone: "" };
    const guardianOnly = { ...rosterStudent, id: "2_guardian", name: "정민지", phone: "", pPhone: identity.phone };
    expect(matchRetreatIntake(identity, { noContact, typo, guardianOnly }))
      .toEqual({ student: null, candidates: [typo, noContact], comparison: null });
    expect(matchRetreatIntake(identity, { noContact }).comparison).toBe(noContact);
    expect(retreatIntakeDifferences(identity, noContact)).toEqual([]);
    expect(matchRetreatIntake({ ...identity, phone: "없음" }, { noContact }).student).toBeNull();
  });

  it("연결된 학생과 대조할 때 양쪽에 있는 정보의 실제 차이만 반환한다", () => {
    const typo = { ...rosterStudent, name: "김민희", phone: "010-1111-1111", buNum: undefined };
    expect(retreatIntakeDifferences(identity, typo)).toEqual(["이름", "학생 전화번호"]);
    expect(retreatIntakeDifferences({ ...identity, phone: "없음" }, rosterStudent)).toEqual(["학생 전화번호"]);
  });

  it("잘못된 연락처를 거부하고 연락처가 없는 기존 응답은 수정할 수 있다", () => {
    expect(normalizeRetreatIntakeIdentity({ ...identity, name: " 김민지 ", phone: "01000000000", classNo: "03" })).toEqual(identity);
    expect(normalizeRetreatIntakeIdentity({ ...identity, phone: "010-0000-0000 보호자" })).toBeNull();
    expect(normalizeRetreatIntakeIdentity({ ...identity, classNo: "0" })).toBeNull();
    expect(normalizeRetreatIntakeIdentity({ ...identity, phone: "없음" })).toEqual({ ...identity, phone: "없음" });
  });
});

describe("수련회 신청 접수 응답", () => {
  it("마감된 신청의 모든 응답 정보를 원본과 대조용 정정으로 구분한다", () => {
    const openForm = "11111111-1111-4111-8111-111111111111";
    const closedForm = "22222222-2222-4222-8222-222222222222";
    const deletedForm = "33333333-3333-4333-8333-333333333333";
    const responseId = "44444444-4444-4444-8444-444444444444";
    const forms = {
      [openForm]: { title: "수련회 신청", open: true },
      [closedForm]: { title: "1차 신청", open: false },
      [deletedForm]: { title: "삭제 신청", open: false, deleted: true },
    };
    const original = { name: "김민지", gender: "여", part: "1", grade: "2", classNo: "3",
      studentPhone: identity.phone, guardianPhone: "010-1111-1111", submittedAt: 50 };
    const corrected = { ...identity, classNo: "4" };
    const responses = {
      [openForm]: { [responseId]: original },
      [closedForm]: { [responseId]: { ...original, submittedAt: 100, encryptedInsurance: { ciphertext: "private" },
        notes: "private", rosterIdentity: corrected, rosterLink: { studentId: "1_student", participantId: "participant", pending: true } } },
      [deletedForm]: { [responseId]: { ...original, rosterLink: { participantId: "from-deleted", studentId: "2_student" } } },
    };
    expect(readRetreatIntakeRows(forms, responses)).toEqual([
      { formId: closedForm, responseId, formTitle: "1차 신청", originalIdentity: identity, identity: corrected, gender: "여",
        guardianPhone: "010-1111-1111", originalGuardianPhone: "010-1111-1111",
        insurance: "", insuranceSealed: false, notes: "private", consent: false, submittedAt: 100,
        studentId: "1_student", participantId: "participant", linkPending: true },
      { formId: openForm, responseId, formTitle: "수련회 신청", originalIdentity: identity, identity, gender: "여",
        guardianPhone: "010-1111-1111", originalGuardianPhone: "010-1111-1111",
        insurance: "", insuranceSealed: false, notes: "", consent: false, submittedAt: 50 },
    ]);
    expect(readRetreatIntakeParticipantIds(responses)).toEqual(new Set(["participant", "from-deleted"]));
  });

  it("보험 동의와 암호문 형식을 확인해 열람 가능 여부만 제공한다", () => {
    const formId = "11111111-1111-4111-8111-111111111111";
    const responseId = "44444444-4444-4444-8444-444444444444";
    const encryptedInsurance = { keyId: "a".repeat(64), ciphertext: "B".repeat(344), consent: true, consentedAt: 50 };
    const fields = { name: identity.name, insurance: "yes", consent: true, submittedAt: 51, encryptedInsurance };
    const project = (response: object) => readRetreatIntakeRows({ [formId]: { title: "수련회 신청" } },
      { [formId]: { [responseId]: response } })[0];

    expect(project(fields)).toMatchObject({ insurance: "yes", consent: true, insuranceSealed: true });
    expect(project(fields)).not.toHaveProperty("encryptedInsurance");
    expect(project({ ...fields, insurance: "no" }).insuranceSealed).toBe(false);
    expect(project({ ...fields, consent: false }).insuranceSealed).toBe(false);
    expect(project({ ...fields, encryptedInsurance: { ...encryptedInsurance, consentedAt: "50" } }).insuranceSealed).toBe(false);
    expect(project({ ...fields, encryptedInsurance: { ...encryptedInsurance, ciphertext: "invalid" } }).insuranceSealed).toBe(false);
  });

  it("보호자 연락처 원본을 보존하고 정정 또는 명시적 비우기를 반영한다", () => {
    const formId = "11111111-1111-4111-8111-111111111111";
    const responseId = "44444444-4444-4444-8444-444444444444";
    const original = { name: identity.name, studentPhone: identity.phone, part: identity.part, grade: identity.grade,
      classNo: identity.classNo, guardianPhone: "010-1111-1111", submittedAt: 50 };
    const project = (guardianPhone: unknown) => readRetreatIntakeRows({ [formId]: { title: "수련회 신청" } }, {
      [formId]: { [responseId]: { ...original, rosterIdentity: { ...identity, guardianPhone } } },
    })[0];

    expect(project("01022222222")).toMatchObject({ identity, originalGuardianPhone: "010-1111-1111",
      guardianPhone: "010-2222-2222", guardianPhoneCorrected: true });
    expect(project("")).toMatchObject({ originalGuardianPhone: "010-1111-1111", guardianPhone: "", guardianPhoneCorrected: true });
    for (const invalid of [undefined, null, "없음", "1234"]) {
      expect(normalizeRetreatIntakeGuardianPhone(invalid)).toBeNull();
      expect(project(invalid)).toMatchObject({ guardianPhone: "010-1111-1111", originalGuardianPhone: "010-1111-1111" });
      expect(project(invalid)).not.toHaveProperty("guardianPhoneCorrected");
    }
  });
});
