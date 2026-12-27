/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Student } from "@/lib/types";
import RetreatOnlineIntake from "./RetreatOnlineIntake";

const mock = vi.hoisted(() => ({ listen: vi.fn(), save: vi.fn(), link: vi.fn() }));
vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("@/lib/rtdb", () => ({ onValue: mock.listen, ref: (_db: unknown, path: string) => path }));
vi.mock("@/lib/db/retreatIntake", () => ({ saveRetreatIntakeIdentity: mock.save, linkRetreatIntake: mock.link }));

const formId = "0d78f77e-2c03-4f51-9beb-1b2365e586b7";
const responseId = "348714d2-ebfb-454c-b641-5f80ffe68fde";
const original = {
  name: "가상학생", studentPhone: "010-0000-0000", guardianPhone: "010-2222-2222",
  gender: "여", part: "1", grade: "2", classNo: "4", submittedAt: 1798187119000,
  encryptedInsurance: { ciphertext: "fixture-private" },
};
const student: Student = {
  name: "가상학생", birth: "", phone: "010-1111-1111", id: "1_sample",
  num: 1, buNum: 1, grade: 2, class: 3, addr: "", pPhone: "", school: "", photo: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  mock.listen.mockImplementation(() => vi.fn());
  mock.save.mockResolvedValue(undefined);
  mock.link.mockResolvedValue(undefined);
});
afterEach(cleanup);

it("비공개 신청 응답의 반과 연락처를 정정한 뒤 이름·반·전화번호로 학생을 연동한다", async () => {
  render(<RetreatOnlineIntake retreatId="sample" students={{ [student.id]: student }} participants={{}}
    rosterLoading={false} onFormsChange={vi.fn()} />);
  expect(mock.listen.mock.calls.map(([path]) => path)).toEqual([
    "retreatsPrivate/sample/applicationForms", "retreatsPrivate/sample/applicationResponses",
  ]);
  const publishResponse = (answer: object) => mock.listen.mock.calls[1][1]({
    val: () => ({ [formId]: { [responseId]: answer } }),
  });
  act(() => {
    mock.listen.mock.calls[0][1]({ val: () => ({ [formId]: { title: "가상 수련회", open: true } }) });
    publishResponse(original);
  });
  expect(screen.getByText("확인 필요")).toBeVisible();
  expect(screen.queryByRole("button", { name: "명단에 연동" })).not.toBeInTheDocument();
  expect(screen.queryByText("fixture-private")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "대조 및 수정" }));
  fireEvent.change(screen.getByLabelText("학생 본인 전화번호"), { target: { value: student.phone } });
  fireEvent.change(screen.getByLabelText("반"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "수정 저장" }));
  expect(await screen.findByText("신청 정보를 수정했습니다.")).toBeVisible();
  const identity = { name: student.name, phone: student.phone, part: "1", grade: "2", classNo: "3" };
  expect(mock.save).toHaveBeenCalledWith("sample", expect.objectContaining({ formId, responseId }), identity);
  expect(mock.link).not.toHaveBeenCalled();
  act(() => publishResponse({ ...original, rosterIdentity: identity }));
  expect(screen.getByText("일치")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "명단에 연동" }));
  expect(await screen.findByText("수련회 명단에 반영했습니다.")).toBeVisible();
  expect(mock.link).toHaveBeenCalledWith("sample", expect.objectContaining({ formId, responseId, identity }), student);
});
