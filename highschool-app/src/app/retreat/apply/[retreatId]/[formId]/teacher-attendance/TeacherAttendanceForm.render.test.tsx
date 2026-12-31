/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TeacherAttendanceForm from "./TeacherAttendanceForm";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("부분참 일정을 입력하고 전송 오류 후 같은 응답으로 다시 제출한다", async () => {
  const send = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ submitted: true }, { status: 201 }));
  const formId = "1da65b73-de74-470d-8122-be84e854ad6f";
  render(<TeacherAttendanceForm retreatId="sample" formId={formId} />);

  expect(screen.queryByLabelText("부분 참석 일정")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("이름"), { target: { value: "예시교사" } });
  fireEvent.change(screen.getByLabelText("소속"), { target: { value: "2부" } });
  fireEvent.click(screen.getByRole("radio", { name: "부분참" }));
  const schedule = screen.getByLabelText("부분 참석 일정");
  expect(schedule).toBeRequired();
  fireEvent.change(schedule, { target: { value: "토요일 오후" } });

  const form = screen.getByRole("form", { name: "교사 참석 응답" });
  fireEvent.submit(form);
  expect(await screen.findByRole("alert")).toHaveTextContent("잠시 후 다시 시도해 주세요.");
  expect(schedule).toHaveValue("토요일 오후");
  fireEvent.submit(form);
  expect(await screen.findByRole("status")).toHaveTextContent("참석 응답을 제출했습니다.");
  expect(send.mock.calls.map(([url]) => url)).toEqual([
    "/api/retreat-applications/teacher-attendance", "/api/retreat-applications/teacher-attendance",
  ]);
  expect(send.mock.calls[0][1]?.body).toBe(send.mock.calls[1][1]?.body);
  expect(JSON.parse(send.mock.calls[0][1]?.body as string)).toMatchObject({
    retreatId: "sample", formId, answers: { name: "예시교사", bu: "2부", status: "부분참", partialSchedule: "토요일 오후" },
  });
});
