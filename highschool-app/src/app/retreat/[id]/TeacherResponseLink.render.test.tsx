/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TeacherResponseLink from "./TeacherResponseLink";

const db = vi.hoisted(() => ({
  linked: vi.fn(), responses: vi.fn(), save: vi.fn(), roster: vi.fn(), toast: vi.fn(),
}));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: db.toast }) }));
vi.mock("@/lib/db", () => ({
  subscribeToTeacherAttendanceSheet: db.linked,
  subscribeToTeacherAttendanceResponses: db.responses,
  saveTeacherAttendanceSheet: db.save,
  loadTeachersFromDB: db.roster,
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("선택한 시트의 교사를 식별하고 카풀 탭에서 같은 시트의 이동 응답을 표시한다", async () => {
  const sheetId = "348714d2-ebfb-454c-b641-5f80ffe68fde";
  const otherSheet = "4ccc2df2-a5dc-4121-a4da-e4b1dbf83128";
  const off = vi.fn();
  db.linked.mockImplementation((_retreat, notify: (id: string | null) => void) => { notify(null); return () => {}; });
  db.responses.mockReturnValue(off);
  db.save.mockResolvedValue(undefined);
  db.roster.mockResolvedValue({ teachers: [
    { name: "예시교사", bu: "1부", classKey: "2학년 1반" },
    { name: "동명교사", bu: "1부", classKey: "1학년 2반" },
    { name: "동명교사", bu: "2부", classKey: "3학년 3반" },
  ] });

  const props = { retreatId: "retreat-fixture", year: 2027, sheets: [
    { id: sheetId, title: "겨울 교사 참석확인서" }, { id: otherSheet, title: "여름 교사 참석확인서" },
  ], sheetListError: false, onRetrySheets: vi.fn() };
  const { rerender } = render(<TeacherResponseLink {...props} carpool={false} />);
  fireEvent.change(screen.getByRole("combobox", { name: "교사 응답 시트" }), { target: { value: sheetId } });
  fireEvent.click(screen.getByRole("button", { name: "연결 설정 저장" }));
  await waitFor(() => expect(db.save).toHaveBeenCalledWith("retreat-fixture", sheetId));
  expect(db.responses).not.toHaveBeenCalled();
  act(() => db.linked.mock.calls[0][1](sheetId));
  expect(db.responses).toHaveBeenCalledWith("retreat-fixture", sheetId, expect.any(Function), expect.any(Function));
  act(() => db.responses.mock.calls[0][2]([
    { id: "a", name: "예시 교사", status: "부분참", travel: "카풀 필요", departurePlace: "예시역" },
    { id: "b", name: "동명교사", status: "부분참", travel: "자차 이용", carpoolAvailable: true, carpoolSeats: 3,
      partialDate: "2027-01-30", departureTime: "오전 10시", departurePlace: "예시교회" },
    { id: "no-offer", name: "미운행교사", status: "부분참", travel: "자차 이용", carpoolAvailable: false },
    { id: "c", name: "동명교사", bu: "2부", status: "부분참", partialSchedule: "예시 일정" },
    { id: "d", name: "전체교사", status: "전참" },
  ]));
  const attendance = within(await screen.findByRole("region", { name: "연결된 교사 참석 응답" }));
  expect(await attendance.findByText("1부 2학년 1반")).toBeVisible();
  expect(attendance.getByText("동명이인 확인 필요")).toBeVisible();
  expect(attendance.getByText("2부 3학년 3반")).toBeVisible();
  expect(attendance.getAllByText("명단에 없음")).toHaveLength(2);

  rerender(<TeacherResponseLink {...props} carpool />);
  const travel = within(screen.getByRole("region", { name: "연결된 교사 이동 응답" }));
  expect(travel.getByText("예시역")).toBeVisible();
  expect(travel.getAllByText("자차 이용")).toHaveLength(2);
  expect(travel.getAllByRole("row")).toHaveLength(4);
  const drivers = within(screen.getByRole("region", { name: "카풀 운영 가능 교사" }));
  expect(drivers.getByText("동명교사")).toBeVisible();
  expect(drivers.getByText("1월 30일(토) · 오전 10시")).toBeVisible();
  expect(drivers.getByText("예시교회 · 탑승 가능 3명")).toBeVisible();
  expect(drivers.getAllByRole("listitem")).toHaveLength(1);
  expect(db.responses).toHaveBeenCalledTimes(1);
  act(() => db.linked.mock.calls[0][1](otherSheet));
  expect(off).toHaveBeenCalledOnce();
  expect(screen.queryByText("예시역")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "카풀 운영 가능 교사" })).not.toBeInTheDocument();
  expect(db.responses).toHaveBeenLastCalledWith("retreat-fixture", otherSheet, expect.any(Function), expect.any(Function));
});
