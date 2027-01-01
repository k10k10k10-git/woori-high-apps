/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Retreat } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  teachers: [] as Record<string, unknown>[], load: vi.fn(), save: vi.fn(), update: vi.fn(), toast: vi.fn(),
}));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: mocks.toast, uiConfirm: vi.fn() }) }));
vi.mock("@/lib/db", () => ({
  getTeachers: async () => mocks.teachers, subscribeToTeachers: (_id: string, done: (list: unknown) => void) => { done(mocks.teachers); return () => {}; },
  saveTeacher: mocks.save, updateTeacher: mocks.update, deleteTeacher: vi.fn(), loadTeachersFromDB: mocks.load, getRetreatIds: async () => [],
}));
import TeachersTab from "./TeachersTab";

const co = (name: string) => ({ name, bu: "1부", classKey: "1학년 4반", originKey: `class:1-1-4:${name}` });
beforeEach(() => {
  vi.clearAllMocks();
  // 공동 담임을 불러오기 전에 대표 담임만 들어온 수련회. 참석 정보가 이미 입력돼 있다.
  mocks.teachers = [{ id: "song", name: "송담임", bu: "1부", classKey: "1학년 4반", status: "부분참", originKey: "class:1-1-4" }];
  mocks.load.mockResolvedValue({ hasStaffNode: true, teachers: [co("김담임"), co("송담임")] });
});
async function open() {
  render(<TeachersTab retreat={{ id: "camp", name: "합성 수련회", year: 2027 } as Retreat} />);
  fireEvent.click(await screen.findByRole("button", { name: /DB에서 불러오기/ }));
  return within(await screen.findByRole("dialog", { name: "출석부 DB에서 교사 불러오기" }));
}

it("빠져 있던 공동 담임만 선택돼 새로 추가된다", async () => {
  const dialog = await open();
  expect(mocks.load).toHaveBeenCalledWith(2027, "camp");
  expect(dialog.getByRole("checkbox", { name: /김담임/ })).toBeChecked();
  expect(dialog.getByRole("checkbox", { name: /송담임/ })).not.toBeChecked();
  fireEvent.click(dialog.getByRole("button", { name: /추가|가져오기|불러오기/ }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
  expect(mocks.save).toHaveBeenCalledWith("camp", expect.objectContaining({ name: "김담임", classKey: "1학년 4반", originType: "class-teacher" }));
  expect(mocks.update).not.toHaveBeenCalled();
});

it("대표 담임이 바뀐 뒤 전체 선택해도 다른 선생님의 기록을 덮지 않는다", async () => {
  mocks.teachers = [
    { id: "song", name: "송담임", bu: "1부", classKey: "1학년 4반", status: "부분참", originKey: "class:1-1-4" },
    { id: "kim", name: "김담임", bu: "1부", classKey: "1학년 4반", status: "전참", originKey: "class:1-1-4:김담임" },
  ];
  mocks.load.mockResolvedValue({ hasStaffNode: true, teachers: [{ ...co("김담임"), originKey: "class:1-1-4" }] });
  const dialog = await open();
  fireEvent.click(dialog.getByRole("button", { name: "전체 선택" }));
  fireEvent.click(dialog.getByRole("button", { name: /추가|가져오기|불러오기/ }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
  expect(mocks.update).toHaveBeenCalledWith("camp", "kim", expect.objectContaining({ name: "김담임" }));
  expect(mocks.save).not.toHaveBeenCalled();
});

it("공동 담임을 확인하지 못하면 안내한다", async () => {
  mocks.load.mockResolvedValue({ hasStaffNode: true, coTeachersUnavailable: true, teachers: [] });
  await open();
  expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining("공동 담임을 확인하지 못해"), "warning");
});
