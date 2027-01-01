/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), roster: vi.fn(), students: vi.fn(), desktop: vi.fn(),
  subscribeStudents: vi.fn<(id: string, year: number, next: (students: unknown) => void) => () => void>(() => () => {}) }));
vi.mock("@/lib/db", () => ({
  getParticipantApplicationEdit: mock.read,
  saveParticipantApplicationEdit: mock.save,
  getParticipantsWithContacts: mock.roster,
  getRetreatStudentsByYear: mock.students,
  getSyncDuplicates: () => Promise.resolve([]),
  hasDifferentContact: (left?: string, right?: string) => !!left && !!right && left !== right,
  subscribeToParticipantsWithContacts: () => () => {},
  subscribeToRetreatStudentsByYear: mock.subscribeStudents,
  subscribeToCellColors: () => () => {},
}));
vi.mock("@/lib/useIsDesktop", () => ({ useIsDesktop: mock.desktop }));
vi.mock("./BackupRestoreButton", () => ({ default: () => null }));

import ParticipantApplicationDialog from "./ParticipantApplicationDialog";
import ParticipantsTab from "./ParticipantsTab";

beforeEach(() => {
  vi.clearAllMocks();
  mock.desktop.mockReturnValue(false);
});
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

  const mismatch = await screen.findByText("보호자 연락처");
  const button = within(mismatch.closest("tr")!).getByRole("button", { name: "가상학생 신청 정보 수정" });
  expect(screen.queryByText("010-0000-0001")).not.toBeInTheDocument();
  fireEvent.click(button);
  const dialog = within(screen.getByRole("dialog", { name: "신청 정보 수정" }));
  expect(await dialog.findByDisplayValue("010-0000-0001")).toBeVisible();
  expect(mock.read).toHaveBeenCalledExactlyOnceWith("camp", "p_0", "form");
});

it.each([false, true])("출석부와 일치하는 학생도 전체 명단에서 수정 창을 연다 (PC %s)", async desktop => {
  mock.desktop.mockReturnValue(desktop);
  const original = { name: "가상학생", gender: "여", part: "1", grade: "2", classNo: "3", studentPhone: "없음", guardianPhone: "010-0000-0001" };
  const edit = { key: "p_0", formId: "form", responseId: "answer", submittedAt: 1, rosterIdentity: "original-roster", original };
  mock.read.mockResolvedValue(edit);
  mock.roster.mockResolvedValue({
    p_0: { name: original.name, gender: "여", bu: "1부", grade: 2, class: 3, studentId: "student", pPhone: original.guardianPhone, registeredAt: "" },
  });
  mock.students.mockResolvedValue({
    student: { id: "student", name: original.name, buNum: 1, grade: 2, class: 3, pPhone: original.guardianPhone },
  });
  render(<ParticipantsTab
    retreat={{ id: "camp", name: "가상 수련회", year: 2026, createdAt: 1, sheetId: "", sheetGid: "", groupCount: 0 }}
    responseSource={{ kind: "application", sheet: { id: "form", title: "가상 신청서" } }}
  />);

  expect(await screen.findByText(/출석부 불일치·매칭 불가 없음/)).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "가상학생 신청 정보 수정" }));
  const dialog = within(screen.getByRole("dialog", { name: "신청 정보 수정" }));
  expect(await dialog.findByDisplayValue(original.name)).toBeVisible();
  expect(mock.read).toHaveBeenCalledExactlyOnceWith("camp", "p_0", "form");
});

it("이름이 조금 다른 출석부 학생을 근거와 함께 보여 준다", async () => {
  mock.roster.mockResolvedValue({
    p_0: { name: "김하나", gender: "여", bu: "1부", grade: 2, class: 3, phone: "010-1234-0123", registeredAt: "" },
  });
  mock.students.mockResolvedValue({
    candidate: { id: "candidate", name: "김하난", buNum: 1, grade: 2, class: 3, phone: "01012340123" },
  });
  render(<ParticipantsTab
    retreat={{ id: "camp", name: "가상 수련회", year: 2026, createdAt: 1, sheetId: "", sheetGid: "", groupCount: 0 }}
    responseSource={{ kind: "application", sheet: { id: "form", title: "가상 신청서" } }}
  />);

  const candidate = await screen.findByText("김하난");
  expect(within(candidate.closest("li")!).getByText("이름 유사 · 같은 반 · 학생 번호 일치")).toBeVisible();
  expect(screen.queryByText("010-1234-0123")).not.toBeInTheDocument();
  expect(screen.queryByText("01012340123")).not.toBeInTheDocument();
});

it("첫 명단은 구독과 함께 쓰되 그새 온 새 명단을 덮지 않고, 재매칭은 출석부를 새로 읽는다", async () => {
  const student = { id: "student", name: "가상학생", buNum: 1, grade: 2, class: 3, pPhone: "010-0000-0001" };
  mock.roster.mockResolvedValue({
    p_0: { name: student.name, gender: "여", bu: "1부", grade: 2, class: 3, studentId: "student", pPhone: "010-0000-0001", registeredAt: "" },
  });
  mock.subscribeStudents.mockImplementationOnce((_id, _year, next) => { next({ student }); return () => {}; });
  mock.students.mockResolvedValue({ student: { ...student, pPhone: "010-0000-0009" } });
  render(<ParticipantsTab
    retreat={{ id: "camp", name: "가상 수련회", year: 2026, createdAt: 1, sheetId: "", sheetGid: "", groupCount: 0 }}
    responseSource={{ kind: "application", sheet: { id: "form", title: "가상 신청서" } }}
  />);

  expect(await screen.findByText(/출석부 불일치·매칭 불가 없음/)).toBeVisible();
  expect(mock.students).toHaveBeenCalledExactlyOnceWith("camp", 2026, { shared: true });
  fireEvent.click(screen.getByRole("button", { name: "DB 재매칭 검토" }));
  await waitFor(() => expect(mock.students).toHaveBeenCalledTimes(2));
  expect(mock.students).toHaveBeenLastCalledWith("camp", 2026);
});
