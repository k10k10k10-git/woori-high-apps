/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
vi.mock("@/lib/db/private", () => ({
  subscribeToTeacherAttendanceResponses: (_retreat: string, _form: string, receive: (rows: object[]) => void) => {
    receive([
      { id: "response-id", name: "가상교사", status: "전참", submittedAt: 1700000000000, insuranceConsent: true, insuranceSealed: true },
      { id: "previous-id", name: "기존교사", status: "전참", submittedAt: 1700000000000, insuranceConsent: true, insuranceSealed: false },
    ]);
    return () => {};
  },
}));
import RetreatInsuranceExport from "./RetreatInsuranceExport";
import RetreatTeacherAttendanceResponses from "./RetreatTeacherAttendanceResponses";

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

it("교사 응답표에서는 번호를 제출한 행의 단건 조회만 제공한다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ allowed: true }))
    .mockResolvedValueOnce(Response.json({ number: "000000-0000001" }));
  render(<RetreatTeacherAttendanceResponses retreatId={form.retreatId} formId={form.formId} />);
  expect(screen.queryByRole("button", { name: "번호 보기" })).not.toBeInTheDocument();
  for (const name of ["기존교사", "가상교사"]) fireEvent.click(screen.getByRole("button", { name: `${name} 응답 더보기` }));
  const number = await screen.findByRole("button", { name: "번호 보기" });
  const teacher = within(number.closest("tr")!);
  expect(teacher.getByText("가상교사")).toBeVisible();
  expect(screen.queryByRole("button", { name: "보험사 제출 파일 받기" })).not.toBeInTheDocument();
  fireEvent.click(teacher.getByRole("button", { name: "번호 보기" }));
  expect(await teacher.findByText("000000-0000001")).toBeVisible();
  expect(fetch.mock.calls[1][1]).toMatchObject({
    method: "POST", cache: "no-store",
    body: JSON.stringify({ retreatId: "retreat", formId: "form", id: "response-id", kind: "teacher" }),
  });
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
