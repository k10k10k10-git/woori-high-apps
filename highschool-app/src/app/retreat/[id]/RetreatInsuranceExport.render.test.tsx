/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  user: { uid: "insurance-admin", getIdToken: async () => "synthetic-token" },
  role: "adminTeam",
  confirm: vi.fn(),
  sheet: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: mock.user, roles: { retreat: mock.role } }) }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ uiConfirm: mock.confirm }) }));
vi.mock("@/lib/firebase", () => ({ auth: { currentUser: mock.user } }));
vi.mock("@/lib/exportUtils", () => ({
  loadXlsx: async () => ({
    utils: { book_new: () => ({}), aoa_to_sheet: mock.sheet, book_append_sheet: vi.fn() }, writeFile: mock.writeFile,
  }),
}));
import RetreatInsuranceExport from "./RetreatInsuranceExport";

const form = { retreatId: "retreat", formId: "form", count: 1 };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  mock.role = "adminTeam";
});

it("행정팀이 번호 보기 버튼을 눌러야 조회하고 숨기거나 역할이 바뀌면 번호를 지운다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ allowed: true }))
    .mockResolvedValueOnce(Response.json({ number: "000000-0000000" }))
    .mockResolvedValueOnce(Response.json({ number: "000000-0000000" }));
  const view = <RetreatInsuranceExport {...form}>{numbers => numbers?.("response-id")}</RetreatInsuranceExport>;
  const { rerender } = render(view);
  fireEvent.click(await screen.findByRole("button", { name: "번호 보기" }));
  expect(await screen.findByText("000000-0000000")).toBeVisible();
  expect(fetch.mock.calls[1][1]).toMatchObject({
    method: "POST", cache: "no-store", body: JSON.stringify({ retreatId: "retreat", formId: "form", id: "response-id" }),
  });
  fireEvent.click(screen.getByRole("button", { name: "번호 숨기기" }));
  expect(screen.queryByText("000000-0000000")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "번호 보기" }));
  expect(await screen.findByText("000000-0000000")).toBeVisible();
  mock.role = "superAdmin";
  rerender(<RetreatInsuranceExport {...form}>{numbers => numbers?.("response-id")}</RetreatInsuranceExport>);
  expect(screen.queryByText("000000-0000000")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /번호|제출 파일/ })).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(3);
});

it.each(["superAdmin", "pastor"])("행정팀이 아닌 계정(%s)은 보험 자료를 요청하지 않는다", role => {
  mock.role = role;
  const fetch = vi.spyOn(globalThis, "fetch");
  render(<RetreatInsuranceExport {...form}>{numbers => numbers?.("response-id")}</RetreatInsuranceExport>);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

it("번호 조회 전용 화면에서는 선택한 응답 한 건만 조회한다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ allowed: true }))
    .mockResolvedValueOnce(Response.json({ number: "000000-0000000" }));
  render(<RetreatInsuranceExport {...form} showExport={false}>{numbers => numbers?.("response-id")}</RetreatInsuranceExport>);
  const reveal = await screen.findByRole("button", { name: "번호 보기" });
  expect(screen.queryByRole("button", { name: /제출 파일/ })).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(reveal);
  expect(await screen.findByText("000000-0000000")).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[1][1]).toMatchObject({
    method: "POST", cache: "no-store", body: JSON.stringify({ retreatId: "retreat", formId: "form", id: "response-id" }),
  });
  expect(mock.writeFile).not.toHaveBeenCalled();
});

it("행정팀 담당자가 확인한 뒤 보험사 제출 자료를 내려받는다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ allowed: true }))
    .mockResolvedValueOnce(Response.json({ rows: [{ id: "response-id", name: "가상 학생", number: "000000-0000000" }] }));
  mock.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<RetreatInsuranceExport {...form} />);
  const button = await screen.findByRole("button", { name: "보험사 제출 파일 받기" });
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  await waitFor(() => expect(mock.writeFile).toHaveBeenCalledOnce());
  expect(fetch.mock.calls[1][1]).toMatchObject({
    method: "POST", cache: "no-store", body: JSON.stringify({ retreatId: "retreat", formId: "form" }),
  });
  expect(mock.sheet).toHaveBeenCalledWith([["이름", "주민등록번호"], ["가상 학생", "000000-0000000"]]);
  expect(screen.queryByText("000000-0000000")).not.toBeInTheDocument();
});
