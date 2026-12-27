/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/db", () => ({ getUnmatchedApplicationEdit: mock.read, saveUnmatchedApplicationEdit: mock.save }));

import UnmatchedApplicationDialog from "./UnmatchedApplicationDialog";

afterEach(cleanup);

it("원본 응답의 정보로 수정 창을 열고 바꾼 반과 보호자 연락처를 함께 보낸다", async () => {
  const original = { name: "가상학생", gender: "여", part: "1", grade: "2", classNo: "3", studentPhone: "없음", guardianPhone: "010-0000-0001" };
  const edit = { key: "p_0", formId: "form", responseId: "answer", submittedAt: 1, rosterIdentity: "original-roster", original };
  const onSaved = vi.fn();
  mock.read.mockResolvedValue(edit);
  mock.save.mockResolvedValue(true);
  render(<UnmatchedApplicationDialog retreatId="camp" year={2026} formId="form" participantKey="p_0" onClose={vi.fn()} onSaved={onSaved} />);
  const dialog = within(screen.getByRole("dialog", { name: "미매칭 신청 정보 수정" }));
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
