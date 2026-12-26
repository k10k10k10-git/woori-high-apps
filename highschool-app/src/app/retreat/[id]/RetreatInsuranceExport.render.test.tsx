/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  user: { uid: "insurance-owner", getIdToken: async () => "synthetic-token" },
  confirm: vi.fn(),
  key: vi.fn(),
  decrypt: vi.fn(),
  sheet: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: mock.user }) }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ uiConfirm: mock.confirm }) }));
vi.mock("@/lib/firebase", () => ({ auth: { currentUser: mock.user } }));
vi.mock("@/features/retreatApplication/insuranceCrypto", () => ({
  readInsurancePrivateKey: mock.key, decryptInsuranceNumber: mock.decrypt,
}));
vi.mock("@/lib/exportUtils", () => ({
  loadXlsx: async () => ({
    utils: { book_new: () => ({}), aoa_to_sheet: mock.sheet, book_append_sheet: vi.fn() }, writeFile: mock.writeFile,
  }),
}));
import RetreatInsuranceExport from "./RetreatInsuranceExport";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("담당자의 확인 후에만 암호문을 받고 브라우저에서만 보험사 제출 파일을 만든다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ allowed: true }))
    .mockResolvedValueOnce(Response.json({
      rows: [
        { id: "response-id", name: "가상 학생", encrypted: { ciphertext: "synthetic-ciphertext" } },
        { id: "failed-response-id", name: "다른 가상 학생", encrypted: { ciphertext: "invalid-ciphertext" } },
      ],
    }));
  mock.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValueOnce(true);
  mock.key.mockResolvedValue({ type: "private" });
  mock.decrypt.mockResolvedValueOnce("000000-0000000").mockRejectedValueOnce(new Error("invalid ciphertext"));
  const { container } = render(<RetreatInsuranceExport retreatId="retreat" formId="form" count={2} />);
  const button = await screen.findByRole("button", { name: "개인키 선택 후 보험사 제출 파일 받기" });
  const input = container.querySelector('input[type="file"]')!;
  const file = new File(["synthetic-private-key"], "church.pem");
  const text = vi.fn().mockResolvedValue("synthetic-private-key");
  Object.defineProperty(file, "text", { value: text });

  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(button).toBeEnabled());
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(text).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(mock.writeFile).toHaveBeenCalledOnce());
  expect(mock.key).toHaveBeenCalledWith("synthetic-private-key");
  expect(fetch.mock.calls[1][1]?.body).toBe(JSON.stringify({ retreatId: "retreat", formId: "form" }));
  expect(mock.decrypt).toHaveBeenCalledWith({ type: "private" }, "synthetic-ciphertext", { id: "response-id", retreatId: "retreat", formId: "form" });
  expect(mock.confirm).toHaveBeenLastCalledWith("보험 번호 1건을 확인할 수 없습니다. 정상 1건만 제출 파일에 담을까요?");
  expect(mock.sheet).toHaveBeenCalledWith([["이름", "주민등록번호"], ["가상 학생", "000000-0000000"]]);
  expect(screen.getByRole("alert")).toHaveTextContent("1건은 제출 파일에서 빠졌습니다");
  expect(screen.queryByText("000000-0000000")).not.toBeInTheDocument();
});
