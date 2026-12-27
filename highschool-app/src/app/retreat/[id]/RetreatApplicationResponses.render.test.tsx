/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { WorkBook } from "xlsx";

const mock = vi.hoisted(() => ({
  listen: vi.fn(),
  unsubscribe: vi.fn(),
  loadXlsx: vi.fn(),
  writeFile: vi.fn(),
  user: { uid: "insurance-admin", getIdToken: async () => "synthetic-token" },
}));
vi.mock("@/lib/firebase", () => ({ db: {}, auth: { currentUser: mock.user } }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: mock.user, roles: { retreat: "adminTeam" } }) }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ uiConfirm: vi.fn() }) }));
vi.mock("@/lib/rtdb", () => ({ onValue: mock.listen, ref: (_db: unknown, path: string) => path }));
vi.mock("@/lib/exportUtils", () => ({ loadXlsx: mock.loadXlsx }));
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
  expect(screen.getByRole("table", { name: "가상 신청서 응답 시트" })).toBeInTheDocument();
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

it("엑셀 응답 시트에는 원본 응답을 문자열로 저장하고 화면에서 조회한 보험 번호는 포함하지 않는다", async () => {
  const xlsx = await import("xlsx");
  mock.loadXlsx.mockResolvedValueOnce({ utils: xlsx.utils, writeFile: mock.writeFile });
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ allowed: true }))
    .mockResolvedValueOnce(Response.json({ number: "000000-0000000" }));
  render(<RetreatApplicationResponses retreatId="sample" formId="form-one" title="가상/신청서" />);
  act(() => mock.listen.mock.calls[0][1]({ val: () => ({
    "348714d2-ebfb-454c-b641-5f80ffe68fde": {
      name: "예시학생", gender: "여", part: "1", grade: "2", classNo: "3",
      studentPhone: "010-0000-0000", guardianPhone: "010-1111-1111",
      insurance: "yes", notes: "=1+1", consent: true, submittedAt: 1798187119000,
      rosterIdentity: { name: "별개로 수정한 이름", guardianPhone: "010-2222-2222" },
      encryptedInsurance: { keyId: "a".repeat(64), ciphertext: "A".repeat(344), consent: true, consentedAt: 1798187119000 },
    },
  }) }));
  fireEvent.click(await screen.findByRole("button", { name: "번호 보기" }));
  expect(await screen.findByText("000000-0000000")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "엑셀 다운로드" }));
  await waitFor(() => expect(mock.writeFile).toHaveBeenCalledOnce());
  const [book, filename] = mock.writeFile.mock.calls[0] as [WorkBook, string];
  const sheet = book.Sheets["신청 응답"];
  expect(filename).toBe("가상_신청서-응답.xlsx");
  expect(sheet.B2.v).toBe("예시학생");
  expect(sheet.E2).toMatchObject({ v: "010-0000-0000", t: "s" });
  expect(sheet.F2.v).toBe("010-1111-1111");
  expect(sheet.H2).toMatchObject({ v: "=1+1", t: "s" });
  expect(sheet.H2.f).toBeUndefined();
  expect(JSON.stringify(sheet)).not.toContain("000000-0000000");
});

it("시트가 닫히면 준비 중이던 다운로드를 취소한다", async () => {
  const xlsx = await import("xlsx");
  let resolveXlsx: (value: unknown) => void = () => {};
  const pendingXlsx = new Promise(resolve => { resolveXlsx = resolve; });
  mock.loadXlsx.mockReturnValueOnce(pendingXlsx);
  const { unmount } = render(<RetreatApplicationResponses retreatId="sample" formId="form-one" title="가상 신청서" />);
  act(() => mock.listen.mock.calls[0][1]({ val: () => ({
    "348714d2-ebfb-454c-b641-5f80ffe68fde": { name: "예시학생", submittedAt: 1798187119000 },
  }) }));
  fireEvent.click(screen.getByRole("button", { name: "엑셀 다운로드" }));
  expect(screen.getByRole("button", { name: "엑셀 준비 중…" })).toBeDisabled();
  unmount();
  await act(async () => { resolveXlsx({ utils: xlsx.utils, writeFile: mock.writeFile }); });
  expect(mock.writeFile).not.toHaveBeenCalled();
});
