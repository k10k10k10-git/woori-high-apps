/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), roster: vi.fn(), students: vi.fn() }));
vi.mock("@/lib/db", () => ({
  getParticipantApplicationEdit: mock.read,
  saveParticipantApplicationEdit: mock.save,
  getParticipantsWithContacts: mock.roster,
  getRetreatStudentsByYear: mock.students,
  getSyncDuplicates: () => Promise.resolve([]),
  hasDifferentContact: (left?: string, right?: string) => !!left && !!right && left !== right,
  subscribeToParticipantsWithContacts: () => () => {},
  subscribeToRetreatStudentsByYear: () => () => {},
  subscribeToCellColors: () => () => {},
}));
vi.mock("@/lib/useIsDesktop", () => ({ useIsDesktop: () => false }));
vi.mock("./BackupRestoreButton", () => ({ default: () => null }));

import ParticipantApplicationDialog from "./ParticipantApplicationDialog";
import ParticipantsTab from "./ParticipantsTab";

beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);

it("원본 응답의 정보로 수정 창을 열고 바꾼 반과 보호자 연락처를 함께 보낸다", async () => {
  const original = { name: "가상학생", gender: "여", part: "1", grade: "2", classNo: "3", studentPhone: "없음", guardianPhone: "010-0000-0001" };
  const edit = { key: "p_0", formId: "form", responseId: "answer", submittedAt: 1, rosterIdentity: "original-roster", original };
  const onSaved = vi.fn();
  mock.read.mockResolvedValue(edit);
  mock.save.mockResolvedValue(true);
  render(<ParticipantApplicationDialog retreatId="camp" year={2026} formId="form" participantKey="p_0" onClose={vi.fn()} onSaved={onSaved} />);
  const dialog = within(screen.getByRole("dialog", { name: "신청 정보 수정" }));
  expect(await dialog.findByDisplayValue("가상학생")).toBeVisible();
  expect(dialog.getByRole("checkbox", { name: "학생 휴대전화 없음" })).toBeChecked();
  fireEvent.change(dialog.getByRole("spinbutton", { name: "반" }), { target: { value: "4" } });
  fireEvent.change(dialog.getByRole("textbox", { name: "보호자 연락처" }), { target: { value: "01000000002" } });
  expect(dialog.getByRole("textbox", { name: "보호자 연락처" })).toHaveValue("010-0000-0002");
  fireEvent.click(dialog.getByRole("button", { name: "저장" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith(true));
  expect(mock.save).toHaveBeenCalledExactlyOnceWith("camp", 2026, edit, {
    ...original, classNo: "4", guardianPhone: "010-0000-0002",
  });
});

it("이미 매칭된 학생의 보호자 연락처만 달라도 불일치 행에서 원본 응답을 연다", async () => {
  const original = { name: "가상학생", gender: "여", part: "1", grade: "2", classNo: "3", studentPhone: "없음", guardianPhone: "010-0000-0001" };
  const edit = { key: "p_0", formId: "form", responseId: "answer", submittedAt: 1, rosterIdentity: "original-roster", original };
  mock.read.mockResolvedValue(edit);
  mock.roster.mockResolvedValue({
    p_0: { name: original.name, gender: "여", bu: "1부", grade: 2, class: 3, studentId: "student", pPhone: original.guardianPhone, registeredAt: "" },
  });
  mock.students.mockResolvedValue({
    student: { id: "student", name: original.name, buNum: 1, grade: 2, class: 3, pPhone: "010-0000-0002" },
  });
  render(<ParticipantsTab
    retreat={{ id: "camp", name: "가상 수련회", year: 2026, createdAt: 1, sheetId: "", sheetGid: "", groupCount: 0 }}
    responseSource={{ kind: "application", sheet: { id: "form", title: "가상 신청서" } }}
  />);

  const button = await screen.findByRole("button", { name: "가상학생 신청 정보 수정" });
  expect(within(button.closest("tr")!).getByText("보호자 연락처")).toBeVisible();
  expect(screen.queryByText("010-0000-0001")).not.toBeInTheDocument();
  fireEvent.click(button);
  const dialog = within(screen.getByRole("dialog", { name: "신청 정보 수정" }));
  expect(await dialog.findByDisplayValue("010-0000-0001")).toBeVisible();
  expect(mock.read).toHaveBeenCalledExactlyOnceWith("camp", "p_0", "form");
});
