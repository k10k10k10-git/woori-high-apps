/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Retreat } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  teachers: [] as Record<string, unknown>[], load: vi.fn(), save: vi.fn(), update: vi.fn(), toast: vi.fn(),
  sheet: vi.fn(), responses: vi.fn(),
}));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: mocks.toast, uiConfirm: vi.fn() }) }));
vi.mock("@/lib/db", () => ({
  getTeachers: async () => mocks.teachers, subscribeToTeachers: (_id: string, done: (list: unknown) => void) => { done(mocks.teachers); return () => {}; },
  saveTeacher: mocks.save, updateTeacher: mocks.update, deleteTeacher: vi.fn(), loadTeachersFromDB: mocks.load, getRetreatIds: async () => [],
  subscribeToTeacherAttendanceSheet: mocks.sheet, subscribeToTeacherAttendanceResponses: mocks.responses,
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

it("시트 응답을 아래 명단에 합치고 확인되지 않은 교사도 표시한다", async () => {
  const formId = "348714d2-ebfb-454c-b641-5f80ffe68fde";
  mocks.sheet.mockImplementation((_id, notify) => { notify(formId); return () => {}; });
  mocks.responses.mockReturnValue(() => {});
  mocks.load.mockResolvedValue({ hasStaffNode: true, teachers: [
    co("김담임"), co("송담임"), co("동명이름"), { ...co("동명이름"), bu: "2부", originKey: "class:2-1-4:동명이름" },
  ] });
  render(<TeachersTab retreat={{ id: "camp", name: "합성 수련회", year: 2027 } as Retreat}
    responseLink={{ sheets: [{ id: formId, title: "교사 확인서" }], sheetListError: false, onRetrySheets: vi.fn() }} />);
  await waitFor(() => expect(mocks.responses).toHaveBeenCalledWith("camp", formId, expect.any(Function), expect.any(Function)));
  await act(async () => mocks.responses.mock.calls.at(-1)?.[2]([
    { id: "new", name: "김담임", status: "부분참", departurePlace: "예시역", travel: "카풀 필요" },
    { id: "duplicate", name: "김담임", status: "전참" },
    { id: "saved", name: "송담임", status: "전참" },
    { id: "ambiguous", name: "동명이름", status: "전참" },
    { id: "unknown", name: "미확인교사", status: "전참" },
  ]));
  const table = within(await screen.findByRole("table"));
  const matched = table.getByRole("row", { name: /김담임/ });
  expect(within(matched).getByText("1학년 4반")).toBeVisible();
  expect(within(matched).getByText("카풀 필요 · 예시역")).toBeVisible();
  expect(within(matched).queryByRole("button", { name: "삭제" })).not.toBeInTheDocument();
  const stored = table.getByRole("row", { name: /송담임/ });
  expect(within(stored).getByText("시트 응답 · 전참")).toBeVisible();
  expect(within(stored).getByRole("button", { name: "수정" })).toBeVisible();
  expect(table.getByRole("row", { name: /동명이름.*동명이인 확인 필요/ })).toBeVisible();
  expect(table.getByRole("row", { name: /미확인교사.*명단에 없음/ })).toBeVisible();
  expect(table.getAllByRole("row")).toHaveLength(5);
  expect(screen.queryByRole("region", { name: "연결된 교사 참석 응답" })).not.toBeInTheDocument();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
});

it("정렬 제목에는 글자로 그린 화살표가 없고, 칸을 누를 때마다 방향이 바뀐다", async () => {
  render(<TeachersTab retreat={{ id: "camp", name: "합성 수련회", year: 2027 } as Retreat} />);
  // 화살표는 globals.css의 `.table-header th[aria-sort]::after`가 그린다. 글자로 또 넣으면 두 개로 보인다.
  const header = await screen.findByRole("columnheader", { name: "부" });
  expect(header).toHaveTextContent(/^부$/);
  fireEvent.click(header);
  expect(header).toHaveAttribute("aria-sort", "ascending");
  fireEvent.click(within(header).getByRole("button", { name: "부" }));
  expect(header).toHaveAttribute("aria-sort", "descending");
  expect(header).toHaveTextContent(/^부$/);
});
