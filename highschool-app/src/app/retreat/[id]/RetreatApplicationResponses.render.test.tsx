/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  listen: vi.fn(),
  unsubscribe: vi.fn(),
  user: { uid: "insurance-admin", getIdToken: async () => "synthetic-token" },
}));
vi.mock("@/lib/firebase", () => ({ db: {}, auth: { currentUser: mock.user } }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: mock.user, roles: { retreat: "adminTeam" } }) }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ uiConfirm: vi.fn() }) }));
vi.mock("@/lib/rtdb", () => ({ onValue: mock.listen, ref: (_db: unknown, path: string) => path }));
import RetreatApplicationResponses from "./RetreatApplicationResponses";

beforeEach(() => {
  vi.clearAllMocks();
  mock.listen.mockReturnValue(mock.unsubscribe);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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

it("동의가 기록된 암호화 응답의 행에만 번호 보기 버튼을 표시한다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ allowed: true }));
  const answers = {
    gender: "여", part: "1", grade: "2", classNo: "3", studentPhone: "없음", guardianPhone: "010-0000-0000",
    insurance: "yes", notes: "", submittedAt: 1798187119000,
    encryptedInsurance: { keyId: "a".repeat(64), ciphertext: "A".repeat(344), consent: true, consentedAt: 1798187119000 },
  };
  render(<RetreatApplicationResponses retreatId="sample" formId="form-one" title="가상 신청서" />);
  act(() => mock.listen.mock.calls[0][1]({ val: () => ({
    "348714d2-ebfb-454c-b641-5f80ffe68fde": { ...answers, name: "동의한 가상 학생", consent: true },
    "348714d2-ebfb-454c-b641-5f80ffe68fdf": { ...answers, name: "거절한 가상 학생", consent: false },
  }) }));
  const consented = screen.getByRole("row", { name: /동의한 가상 학생/ });
  expect(await within(consented).findByRole("button", { name: "번호 보기" })).toBeVisible();
  expect(within(screen.getByRole("row", { name: /거절한 가상 학생/ }))
    .queryByRole("button", { name: "번호 보기" })).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
});
