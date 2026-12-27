/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Student } from "@/lib/types";
import RetreatOnlineIntake from "./RetreatOnlineIntake";

const mock = vi.hoisted(() => ({ listen: vi.fn(), save: vi.fn(), link: vi.fn(), viewNumber: vi.fn() }));
vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("@/lib/rtdb", () => ({ onValue: mock.listen, ref: (_db: unknown, path: string) => path }));
vi.mock("@/lib/db/retreatIntake", () => ({ saveRetreatIntakeIdentity: mock.save, linkRetreatIntake: mock.link }));
vi.mock("./RetreatInsuranceExport", () => ({
  default: ({ retreatId, formId, showExport, children }: {
    retreatId: string;
    formId: string;
    showExport?: boolean;
    children?: (renderNumber: (id: string) => ReactNode) => ReactNode;
  }) => children?.(id => <button type="button" onClick={() => mock.viewNumber(retreatId, formId, id, showExport)}>번호 보기</button>),
}));

const formId = "0d78f77e-2c03-4f51-9beb-1b2365e586b7";
const otherFormId = "1da65b73-de74-470d-8122-be84e854ad6f";
const responseId = "348714d2-ebfb-454c-b641-5f80ffe68fde";
const otherResponseId = "4ccc2df2-a5dc-4121-a4da-e4b1dbf83128";
const original = {
  name: "가상학생", studentPhone: "010-0000-0000", guardianPhone: "010-2222-2222",
  gender: "여", part: "1", grade: "2", classNo: "4", submittedAt: 1798187119000,
  insurance: "no", consent: true, notes: "예시 응답 비고",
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

function publishIntake(forms: Record<string, object>, responses: Record<string, Record<string, object>>) {
  act(() => {
    mock.listen.mock.calls[0][1]({ val: () => forms });
    mock.listen.mock.calls[1][1]({ val: () => responses });
  });
}

it("비공개 신청 응답의 반을 정정한 뒤 이름·반·전화번호로 학생을 연동한다", async () => {
  render(<RetreatOnlineIntake retreatId="sample" students={{ [student.id]: student }} participants={{}}
    rosterLoading={false} onFormsChange={vi.fn()} />);
  expect(mock.listen.mock.calls.map(([path]) => path)).toEqual([
    "retreatsPrivate/sample/applicationForms", "retreatsPrivate/sample/applicationResponses",
  ]);
  const publishResponse = (answer: object) => mock.listen.mock.calls[1][1]({
    val: () => ({ [formId]: { [responseId]: answer } }),
  });
  publishIntake({ [formId]: { title: "가상 수련회", open: true } }, {
    [formId]: { [responseId]: { ...original, studentPhone: student.phone } },
  });
  const review = within(screen.getByRole("region", { name: "출석부 대조" }));
  const information = within(screen.getByRole("region", { name: "신청 정보" }));
  expect(review.getByText("확인 필요")).toBeVisible();
  expect(screen.queryByRole("button", { name: "명단에 연동" })).not.toBeInTheDocument();
  fireEvent.click(information.getByRole("button", { name: "대조 및 수정" }));
  fireEvent.change(screen.getByLabelText("반"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "수정 저장" }));
  expect(await screen.findByText("신청 정보를 수정했습니다.")).toBeVisible();
  const identity = { name: student.name, phone: student.phone, part: "1", grade: "2", classNo: "3" };
  expect(mock.save.mock.calls[0]?.slice(0, 3)).toEqual([
    "sample", expect.objectContaining({ formId, responseId }), identity,
  ]);
  expect(mock.link).not.toHaveBeenCalled();
  act(() => publishResponse({ ...original, rosterIdentity: identity }));
  expect(information.getByText("일치")).toBeVisible();
  expect(review.queryByText("확인 필요")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "명단에 연동" }));
  expect(await screen.findByText("수련회 명단에 반영했습니다.")).toBeVisible();
  expect(mock.link).toHaveBeenCalledWith("sample", expect.objectContaining({ formId, responseId, identity }), student);
});

it("보호자 연락처를 정정하면 원래 연락처를 보존하고 출석부 대조 결과를 유지한다", async () => {
  const guardianPhone = "010-9876-5432";
  const answer = { ...original, studentPhone: student.phone };
  const identity = { name: student.name, phone: student.phone, part: "1", grade: "2", classNo: "4" };
  render(<RetreatOnlineIntake retreatId="sample" students={{ [student.id]: student }} participants={{}}
    rosterLoading={false} onFormsChange={vi.fn()} />);
  publishIntake({ [formId]: { title: "가상 수련회" } }, { [formId]: { [responseId]: answer } });

  const review = within(screen.getByRole("region", { name: "출석부 대조" }));
  const information = within(screen.getByRole("region", { name: "신청 정보" }));
  expect(review.getByText("확인 필요")).toBeVisible();
  fireEvent.click(information.getByRole("button", { name: "대조 및 수정" }));
  const phone = information.getByLabelText("보호자 연락처");
  expect(phone).toHaveValue(original.guardianPhone);
  fireEvent.change(phone, { target: { value: guardianPhone } });
  fireEvent.click(information.getByRole("button", { name: "수정 저장" }));
  expect(await information.findByText("신청 정보를 수정했습니다.")).toBeVisible();
  expect(mock.save).toHaveBeenCalledWith("sample", expect.objectContaining({ formId, responseId }), identity, guardianPhone);
  expect(mock.link).not.toHaveBeenCalled();

  act(() => mock.listen.mock.calls[1][1]({ val: () => ({
    [formId]: { [responseId]: { ...answer, rosterIdentity: { ...identity, guardianPhone } } },
  }) }));
  expect(information.getByText(guardianPhone)).toBeVisible();
  expect(information.getByText(/^원래 신청 정보/)).toHaveTextContent(original.guardianPhone);
  expect(review.getByText("확인 필요")).toBeVisible();
});

it("출석부 대조에는 비교할 학생이 분명한 불일치만 표시하고 신청 정보에는 전체 응답을 표시한다", () => {
  const exactStudent = { ...student, id: "1_exact", name: "일치학생", phone: "010-3333-3333" };
  const duplicate = { ...student, id: "1_duplicate", name: "동명학생", phone: "010-4444-4444" };
  const secondDuplicate = { ...duplicate, id: "1_duplicate_other" };
  const students = Object.fromEntries([student, exactStudent, duplicate, secondDuplicate].map(item => [item.id, item]));
  render(<RetreatOnlineIntake retreatId="sample" students={students} participants={{}}
    rosterLoading={false} onFormsChange={vi.fn()} />);
  publishIntake({ [formId]: { title: "가상 수련회" }, [otherFormId]: { title: "추가 신청서" } }, {
    [formId]: {
      [responseId]: { ...original, studentPhone: student.phone },
      [otherResponseId]: { ...original, name: exactStudent.name, studentPhone: exactStudent.phone, classNo: "3" },
    },
    [otherFormId]: {
      [responseId]: { ...original, name: duplicate.name, studentPhone: duplicate.phone, classNo: "3" },
      [otherResponseId]: { ...original, name: "명단밖학생", studentPhone: "010-5555-5555" },
    },
  });

  const review = within(screen.getByRole("region", { name: "출석부 대조" }));
  const information = screen.getByRole("region", { name: "신청 정보" });
  expect(review.getAllByText("확인 필요")).toHaveLength(1);
  expect(review.getByText(student.name)).toBeVisible();
  const link = review.getByRole("link", { name: "신청 정보 보기" });
  const fragment = link.getAttribute("href") ?? "";
  expect(fragment).toMatch(/^#.+/);
  const target = document.getElementById(decodeURIComponent(fragment.slice(1)));
  expect(information).toContainElement(target);
  expect(target).toHaveTextContent(student.name);

  for (const name of [exactStudent.name, duplicate.name, "명단밖학생"]) {
    expect(review.queryByText(name)).not.toBeInTheDocument();
    expect(within(information).getByText(name)).toBeVisible();
  }
  expect(within(information).getByRole("button", { name: "명단에 연동" })).toBeVisible();
});

it("신청서별 보험 조회는 암호화된 응답의 원래 신청서와 응답 ID만 전달한다", () => {
  const sealed = {
    keyId: "a".repeat(64), ciphertext: "F".repeat(342) + "==", consent: true, consentedAt: original.submittedAt,
  };
  render(<RetreatOnlineIntake retreatId="sample" students={{}} participants={{}}
    rosterLoading={false} onFormsChange={vi.fn()} />);
  publishIntake({ [formId]: { title: "가상 수련회" }, [otherFormId]: { title: "추가 신청서" } }, {
    [formId]: {
      [responseId]: { ...original, insurance: "yes", encryptedInsurance: sealed },
      [otherResponseId]: { ...original, name: "미동의학생", insurance: "yes", consent: false, encryptedInsurance: sealed },
    },
    [otherFormId]: {
      [responseId]: { ...original, name: "별도신청학생", insurance: "yes", encryptedInsurance: sealed },
    },
  });

  const information = within(screen.getByRole("region", { name: "신청 정보" }));
  expect(information.getByRole("heading", { name: /^가상 수련회/ })).toBeVisible();
  expect(information.getByRole("heading", { name: /^추가 신청서/ })).toBeVisible();
  expect(information.getAllByText(original.guardianPhone)).toHaveLength(3);
  expect(information.getAllByText(original.notes)).toHaveLength(3);
  expect(information.getByText("미동의")).toBeVisible();
  expect(information.getAllByText("신청 · 번호 암호화")).toHaveLength(2);
  expect(information.queryByText(sealed.ciphertext)).not.toBeInTheDocument();
  const numberButtons = information.getAllByRole("button", { name: "번호 보기" });
  expect(numberButtons).toHaveLength(2);
  numberButtons.forEach(button => fireEvent.click(button));
  expect(mock.viewNumber).toHaveBeenCalledTimes(2);
  expect(mock.viewNumber).toHaveBeenCalledWith("sample", formId, responseId, false);
  expect(mock.viewNumber).toHaveBeenCalledWith("sample", otherFormId, responseId, false);
});
