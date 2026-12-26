/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ listen: vi.fn(), unsubscribe: vi.fn() }));
vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("@/lib/rtdb", () => ({ onValue: mock.listen, ref: (_db: unknown, path: string) => path }));
import RetreatApplicationResponses from "./RetreatApplicationResponses";

beforeEach(() => {
  vi.clearAllMocks();
  mock.listen.mockReturnValue(mock.unsubscribe);
});
afterEach(cleanup);

it("선택한 신청서의 비공개 응답만 읽고 화면을 떠나면 구독을 닫는다", () => {
  const { unmount } = render(<RetreatApplicationResponses retreatId="sample" formId="form-one" title="가상 신청서" />);
  expect(mock.listen.mock.calls[0][0]).toBe("retreatsPrivate/sample/applicationResponses/form-one");
  act(() => mock.listen.mock.calls[0][1]({ val: () => ({
    "348714d2-ebfb-454c-b641-5f80ffe68fde": {
      name: "예시학생", gender: "여", part: "1", grade: "2", classNo: "3", studentPhone: "없음",
      guardianPhone: "010-0000-0000", insurance: "yes", notes: "", consent: true, submittedAt: 1798187119000,
    },
  }) }));
  expect(screen.getByRole("table", { name: "가상 신청서 신청 응답" })).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "접수 번호" })).not.toBeInTheDocument();
  expect(screen.queryByText("348714D2")).not.toBeInTheDocument();
  expect(screen.getByText("예시학생")).toBeVisible();
  expect(screen.getByText("010-0000-0000")).toBeVisible();
  unmount();
  expect(mock.unsubscribe).toHaveBeenCalledOnce();
});

it("조회가 실패하면 빈 응답과 구분하고 다시 불러온다", () => {
  render(<RetreatApplicationResponses retreatId="sample" formId="form-one" title="가상 신청서" />);
  act(() => mock.listen.mock.calls[0][2](new Error("network unavailable")));
  expect(screen.getByRole("alert")).toHaveTextContent("응답을 불러오지 못했습니다.");
  expect(screen.queryByText("아직 제출된 응답이 없습니다.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(mock.listen).toHaveBeenCalledTimes(2);
  act(() => mock.listen.mock.calls[1][1]({ val: () => null }));
  expect(screen.getByText("아직 제출된 응답이 없습니다.")).toBeVisible();
});
