import { expect, it } from "vitest";
import { buildSheetSyncPlan } from "@/lib/participantSyncPreview";
import { splitParticipants } from "@/lib/participantPrivacy";
import { participantsFromApplicationResponses, readApplicationResponses, resolveRetreatResponseSource } from "./responses";

it("기존 Google 시트와 선택한 사이트 시트를 구분하고 여러 사이트 시트를 임의로 선택하지 않는다", () => {
  const sheets = [{ id: "form-one", title: "가상 신청서" }, { id: "form-two", title: "두 번째 가상 신청서" }];
  const google = { sheetId: "google-sheet", sheetGid: "7" };
  const noGoogle = { sheetId: "", sheetGid: "" };
  expect(resolveRetreatResponseSource(google, null, sheets)).toEqual({ kind: "google", ...google });
  expect(resolveRetreatResponseSource(google, "form-two", sheets)).toEqual({ kind: "application", sheet: sheets[1] });
  expect(resolveRetreatResponseSource(noGoogle, null, [sheets[0]])).toEqual({ kind: "application", sheet: sheets[0] });
  expect(resolveRetreatResponseSource(noGoogle, null, sheets).kind).toBe("unavailable");
  expect(resolveRetreatResponseSource(google, "deleted", sheets).kind).toBe("unavailable");
});

it("동의한 신청을 최초 응답 순서로 기존 미리보기에 연결하며 보험 번호와 원문을 명단에 넣지 않는다", () => {
  const submittedAt = Date.UTC(2026, 11, 24, 15, 30);
  const answer = {
    name: "가상학생", gender: "여", part: "2", grade: "3", classNo: "4", studentPhone: "없음", guardianPhone: "010-0000-0001",
    insurance: "yes", notes: "가상 응답의 비공개 메모", consent: true, submittedAt,
    encryptedInsurance: { keyId: "a".repeat(64), ciphertext: "A".repeat(344), consent: true, consentedAt: submittedAt },
  };
  const rows = readApplicationResponses({
    "348714d2-ebfb-454c-b641-5f80ffe68fde": { ...answer, submittedAt: submittedAt + 1000, studentPhone: "010-0000-0000" },
    "348714d2-ebfb-454c-b641-5f80ffe68fdf": answer,
    "348714d2-ebfb-454c-b641-5f80ffe68fdd": { ...answer, name: "미동의", consent: false },
  });
  expect(rows.map(row => row.insuranceSealed)).toEqual([true, true, false]);
  const formId = "348714d2-ebfb-454c-b641-5f80ffe68fda";
  const source = participantsFromApplicationResponses(rows, formId);
  const plan = buildSheetSyncPlan(source, {}, {});
  expect(plan.summary).toMatchObject({ sourceCount: 2, nextCount: 1, duplicateGroupCount: 1 });
  expect(plan.participants.p_0).toEqual({
    name: "가상학생", gender: "여", bu: "2부", grade: 3, class: 4,
    registeredAt: "2026. 12. 25 오전 12:30:00", phone: null, pPhone: "010-0000-0001", studentId: null,
    applicationResponse: { formId, responseId: "348714d2-ebfb-454c-b641-5f80ffe68fdf" },
  });
  expect(JSON.stringify(plan)).not.toMatch(/가상 응답의 비공개 메모|ciphertext|encryptedInsurance/);
  const saved = splitParticipants(plan.participants);
  expect(saved.contacts.p_0).toEqual({ pPhone: "010-0000-0001", applicationResponse: plan.participants.p_0.applicationResponse });
  expect(saved.publicParticipants.p_0).not.toHaveProperty("pPhone");
  expect(saved.publicParticipants.p_0).not.toHaveProperty("applicationResponse");
  const legacy = { p_0: { ...saved.publicParticipants.p_0, pPhone: saved.contacts.p_0.pPhone } };
  expect(buildSheetSyncPlan(source, {}, legacy).summary.changedCount).toBe(1);
});
