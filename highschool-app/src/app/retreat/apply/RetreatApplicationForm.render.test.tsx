/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as insuranceCrypto from "@/features/retreatApplication/insuranceCrypto";
import RetreatApplicationPage from "./page";
import RetreatApplicationForm from "./RetreatApplicationForm";

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private readonly notify: (entries: { intersectionRatio: number }[]) => void) {}
    observe() { this.notify([{ intersectionRatio: 1 }]); }
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("첫 화면에서 신청 기간, 회비, 입금과 환불 안내가 보인다", () => {
  render(<RetreatApplicationForm intake={null} paymentAccount="예시 은행 계좌" contact={{ name: "예시 목사", phone: "010-0000-0000" }} />);

  const fees = within(screen.getByRole("region", { name: "신청 및 회비" }));
  expect(fees.getByText("1차 등록")).toBeVisible();
  expect(fees.getByText("2차 등록")).toBeVisible();
  expect(fees.getByText("6월 21일(주일) ~ 7월 5일(주일)")).toBeVisible();
  expect(fees.getByText("75,000원")).toBeVisible();
  expect(fees.getByText("80,000원")).toBeVisible();
  expect(fees.getByRole("heading", { name: "회비 납부 방법" })).toBeVisible();
  expect(fees.getByText("예시 은행 계좌")).toBeVisible();
  expect(fees.getByText("입금자명")).toBeVisible();
  expect(fees.getByText("111양현서")).toBeVisible();
  expect(fees.getByText(/출발 4일 전\(월요일\)까지 100%/)).toBeVisible();
  expect(fees.getByText(/비용이 부담되는 경우 선생님과 교역자/)).toBeVisible();
  expect(fees.getByRole("link", { name: "010-0000-0000" })).toHaveAttribute("href", "tel:01000000000");
});

it("첫 화면에서 포스터 없이 신청서를 시작할 수 있다", () => {
  render(<RetreatApplicationForm intake={null} />);

  expect(screen.queryByRole("img", { name: "수련회 포스터" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "신청서 미리보기" })).toBeVisible();
  expect(screen.getByRole("link", { name: "모바일로 보기" })).toHaveAttribute("href", "/retreat/apply?view=mobile");
});

it("기존 신청서의 일정·장소와 회비 사이에 포스터를 표시하고 안내 끝에서 신청 버튼을 보여준다", () => {
  let intersect: (ratio: number) => void = () => {};
  const scroll = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(notify: (entries: { intersectionRatio: number }[]) => void) {
      intersect = ratio => notify([{ intersectionRatio: ratio }]);
    }
    observe(marker: HTMLElement) { marker.scrollIntoView = scroll; }
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  render(<RetreatApplicationForm intake={{ retreatId: "sample", formId: "sample" }} posterSrc="/test-poster.png" details={{
    title: "마스터 플랜", titleAccent: "플랜", scripture: "가상 성구", dates: "1월 31일",
    venue: "가상 장소", address: "가상 주소", paymentSchedule: "1월 30일까지 입금", paymentAccount: "가상 계좌",
  }} />);

  const poster = screen.getByRole("img", { name: "수련회 포스터" });
  const title = screen.getByRole("heading", { level: 1, name: "마스터 플랜" });
  expect(poster).toHaveAttribute("src", "/test-poster.png");
  expect(poster.previousElementSibling).toContainElement(screen.getByText("일정"));
  expect(poster.previousElementSibling).toContainElement(screen.getByText("장소"));
  expect(poster.nextElementSibling).toBe(screen.getByRole("region", { name: "신청 및 회비" }));
  expect(title.querySelector("strong")).toHaveTextContent("플랜");
  expect(screen.getByText(/출발 4일 전\(월요일\)까지 100% 환불/)).toBeVisible();
  expect(screen.getByText(/양현서 목사/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "수련회 안내 끝으로 이동" }));
  expect(scroll).toHaveBeenCalledWith({ block: "end", behavior: "smooth" });
  act(() => intersect(0.5));
  expect(screen.queryByRole("button", { name: "신청서 작성하기" })).not.toBeInTheDocument();
  act(() => intersect(1));
  expect(screen.getByRole("button", { name: "신청서 작성하기" })).toBeVisible();
  expect(screen.queryByText("신청서를 작성한 뒤 회비를 입금해 주세요.")).not.toBeInTheDocument();
});

it("생성한 신청서는 목업의 여름수련회 정보 대신 작성한 내용을 보여준다", () => {
  const details = {
    title: "가상 겨울수련회", scripture: "가상 성구", dates: "2월 1일", venue: "가상 수련원",
    address: "가상 주소", firstRegistrationPeriod: "1월 10~15일", secondRegistrationPeriod: "1월 16~30일",
    paymentAccount: "가상 납부 계좌",
  };
  render(<RetreatApplicationForm details={details} intake={{ retreatId: "example", formId: "example" }} />);
  const heading = screen.getByRole("heading", { name: details.title });
  expect(heading).toBeVisible();
  expect(heading.previousElementSibling).toBeNull();
  expect(heading.querySelector("strong")).toBeNull();
  for (const value of [details.scripture, details.dates, details.venue, details.address, details.paymentAccount]) {
    expect(screen.getByText(value, { exact: false })).toBeVisible();
  }
  const fees = within(screen.getByRole("region", { name: "신청 및 회비" }));
  expect(fees.getAllByRole("term").map(term => term.textContent)).toEqual(["1차 등록기간", "2차 등록기간"]);
  expect(fees.getAllByRole("definition").map(definition => definition.textContent))
    .toEqual([details.firstRegistrationPeriod, details.secondRegistrationPeriod]);
  expect(screen.queryByText("대웅경영개발원")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "신청서 작성하기" })).toBeVisible();
});

it("기존 신청서에서 저장된 입금 일정 안내도 계속 표시한다", () => {
  render(<RetreatApplicationForm details={{
    title: "기존 신청서", scripture: "가상 성구", dates: "1월 31일", venue: "가상 장소",
    address: "가상 주소", paymentSchedule: "1월 30일까지 입금", paymentAccount: "가상 납부 계좌",
  }} intake={null} />);
  const fees = within(screen.getByRole("region", { name: "신청 및 회비" }));
  expect(fees.getByText("1월 30일까지 입금")).toBeVisible();
  expect(fees.queryByText("1차 등록기간")).not.toBeInTheDocument();
});

it("공유 신청서에서 강조색을 함께 쓰고 일정과 입금 마감일에 요일을 보여준다", () => {
  render(<RetreatApplicationForm details={{
    retreatName: "2027 고등부 겨울수련회", title: "Do you love me?", titleAccent: "love me?", titleAccentColor: "#2856ba",
    scripture: "가상 성구", dates: "2026-12-30~2027-01-02", venue: "가상 장소",
    address: "가상 주소", firstRegistrationDeadline: "2026-12-20", firstRegistrationFee: "75000",
    secondRegistrationDeadline: "2026-12-26", secondRegistrationFee: "80000", paymentAccount: "가상 계좌",
  }} intake={{ retreatId: "example", formId: "example" }} posterSrc="/test-poster.png" />);
  const title = screen.getByRole("heading", { level: 1, name: "Do you love me?" });
  expect(title).toBeVisible();
  expect(title.previousElementSibling).toHaveTextContent("2027 고등부 겨울수련회");
  expect(title.firstChild?.textContent).toBe("Do you ");
  expect(title.querySelector("strong")).toHaveTextContent(/^love me\?$/);
  const accent = title.querySelector("strong");
  const theme = title.closest<HTMLElement>("[data-custom-accent]");
  expect(theme?.style.getPropertyValue("--accent")).toBe("#2856ba");
  expect(accent).not.toHaveAttribute("style");
  expect(theme).toContainElement(accent);
  expect(theme).toContainElement(screen.getByText("2027 고등부 겨울수련회"));
  expect(theme).toContainElement(screen.getByRole("button", { name: "신청서 작성하기" }));
  expect(screen.getByText("12월 30일(수) ~ 1월 2일(토)")).toBeVisible();
  const feeSection = screen.getByRole("region", { name: "입금 및 회비" });
  const poster = screen.getByRole("img", { name: "수련회 포스터" });
  expect(poster.previousElementSibling).toContainElement(screen.getByText("12월 30일(수) ~ 1월 2일(토)"));
  expect(poster.nextElementSibling).toBe(feeSection);
  const fees = within(feeSection);
  expect(fees.getAllByRole("term").map(term => term.textContent)).toEqual([
    "1차 등록 12월 20일(주일) 마감", "2차 등록 12월 26일(토) 마감",
  ]);
  expect(fees.getAllByRole("definition").map(definition => definition.textContent)).toEqual(["75,000원", "80,000원"]);
});

it("밝은 선택색도 공유 신청서에서 읽을 수 있는 같은 계열의 색으로 표시한다", () => {
  render(<RetreatApplicationForm details={{
    title: "가상 신청서", titleAccentColor: "#ffffff", titleAccent: "신청서", scripture: "가상 성구",
    dates: "1월 31일", venue: "가상 장소", address: "가상 주소",
    paymentSchedule: "1월 30일까지 입금", paymentAccount: "가상 납부 계좌",
  }} intake={null} />);
  const title = screen.getByRole("heading", { name: "가상 신청서" });
  expect(title.closest<HTMLElement>("[data-custom-accent]")?.style.getPropertyValue("--accent")).toBe("#616161");
});

it("모바일 미리보기에서는 390px 너비로 실제 신청서 화면을 연다", async () => {
  render(await RetreatApplicationPage({ searchParams: Promise.resolve({ view: "mobile" }) }));

  const preview = screen.getByTitle("모바일 수련회 신청서");
  expect(preview).toHaveAttribute("src", "/retreat/apply");
  expect(preview).toHaveAttribute("width", "390");
  expect(screen.getByRole("link", { name: "전체 화면으로" })).toHaveAttribute("href", "/retreat/apply");
});

function fillStudentInformation() {
  fireEvent.change(screen.getByRole("textbox", { name: "학생 이름" }), { target: { value: "예시학생" } });
  fireEvent.click(screen.getByRole("radio", { name: "남" }));
  fireEvent.click(screen.getByRole("radio", { name: "1부" }));
  fireEvent.click(screen.getByRole("radio", { name: "1학년" }));
  fireEvent.change(screen.getByRole("combobox", { name: "반" }), { target: { value: "1" } });
}

it("연락처의 하이픈을 입력 즉시 채우고 제출 화면에서는 기존 접수 번호를 표시하지 않는다", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const submit = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ receipt: "TESTCODE" }), { status: 201 }),
  );
  render(<RetreatApplicationForm intake={{ retreatId: "sample", formId: "sample" }} paymentAccount="가상 납부 계좌"
    classChoices={{ "1-1": { "1": "1반-예시교사, 공동담임선생님" }, "2-1": { "2": "2반-다른교사선생님" } }} />);
  fireEvent.click(screen.getByRole("button", { name: "신청서 작성하기" }));
  fillStudentInformation();
  expect(screen.getByRole("option", { name: "1반-예시교사, 공동담임선생님" })).toHaveValue("1");
  expect(screen.queryByRole("option", { name: "2반-다른교사선생님" })).not.toBeInTheDocument();

  const student = screen.getByRole("textbox", { name: "학생 연락처" });
  const guardian = screen.getByRole("textbox", { name: "보호자 연락처" });
  for (const [typed, formatted] of [["0100", "010-0"], ["010-00000", "010-0000-0"], ["010-0000-0000", "010-0000-0000"]]) {
    fireEvent.change(student, { target: { value: typed } });
    expect(student).toHaveValue(formatted);
  }
  fireEvent.change(guardian, { target: { value: "010 0000 0000" } });
  expect(guardian).toHaveValue("010-0000-0000");
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.click(screen.getByRole("radio", { name: "신청하지 않습니다" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "신청 정보 수집 및 이용에 동의합니다" }));
  fireEvent.click(screen.getByRole("button", { name: "신청서 제출" }));

  expect(await screen.findByRole("heading", { name: "신청서를 제출했어요" })).toBeVisible();
  expect(screen.getByText("111예시학생")).toBeVisible();
  expect(screen.getByText("가상 납부 계좌")).toBeVisible();
  expect(screen.queryByText("접수 번호")).not.toBeInTheDocument();
  expect(screen.queryByText("TESTCODE")).not.toBeInTheDocument();
  expect(JSON.parse(submit.mock.calls[0][1]?.body as string).answers).toMatchObject({
    classNo: "1", studentPhone: "010-0000-0000", guardianPhone: "010-0000-0000",
  });
});

it("선택한 부와 학년에 등록된 반이 없으면 반 번호를 직접 입력할 수 있다", () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  render(<RetreatApplicationForm intake={{ retreatId: "sample", formId: "sample" }}
    classChoices={{ "1-2": { "3": "3반-예시교사선생님" } }} />);
  fireEvent.click(screen.getByRole("button", { name: "신청서 작성하기" }));
  fireEvent.click(screen.getByRole("radio", { name: "1부" }));
  fireEvent.click(screen.getByRole("radio", { name: "2학년" }));
  fireEvent.change(screen.getByRole("combobox", { name: "반" }), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("radio", { name: "1학년" }));
  const classNo = screen.getByRole("textbox", { name: "반" });
  expect(classNo).toHaveValue("");
  fireEvent.change(classNo, { target: { value: "４" } });
  expect(classNo).toHaveValue("4");
});

it.each([
  { choice: "동의합니다.", insuranceAnswer: "yes" },
  { choice: "동의하지 않습니다.", insuranceAnswer: "no" },
])("공유 신청서에서 보험 입력란을 펼치고 $choice 선택에 따라 보험 신청 여부만 전송한다", async ({ choice, insuranceAnswer }) => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const submit = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ receipt: "TESTCODE" }), { status: 201 }),
  );
  render(<RetreatApplicationForm intake={{ retreatId: "sample", formId: "sample" }} />);
  fireEvent.click(screen.getByRole("button", { name: "신청서 작성하기" }));
  fillStudentInformation();
  fireEvent.click(screen.getByRole("checkbox", { name: "학생 휴대전화 없음" }));
  fireEvent.change(screen.getByRole("textbox", { name: "보호자 연락처" }), { target: { value: "01000000000" } });
  fireEvent.click(screen.getByRole("button", { name: "다음" }));

  const insurance = within(screen.getByRole("form", { name: "보험·기타" }));
  expect(insurance.queryByRole("textbox", { name: /주민등록번호/ })).not.toBeInTheDocument();
  fireEvent.click(insurance.getByRole("radio", { name: "신청합니다" }));
  const number = insurance.getByRole("textbox", { name: "주민등록번호 예시 입력" });
  expect(number).not.toBeRequired();
  fireEvent.change(number, { target: { value: "1111111111111" } });
  expect(number).toHaveValue("");
  fireEvent.change(number, { target: { value: "0000000" } });
  expect(number).toHaveValue("000000-0");
  fireEvent.change(number, { target: { value: "0000000000000" } });
  expect(number).toHaveValue("000000-0000000");
  const consent = within(insurance.getByRole("group", { name: "개인정보 수집 및 이용 동의" }));
  fireEvent.click(insurance.getByRole("button", { name: "다음" }));
  expect(number).toBeVisible();
  fireEvent.click(consent.getByRole("radio", { name: choice }));
  if (insuranceAnswer === "no") expect(number).toHaveValue("");
  fireEvent.click(insurance.getByRole("button", { name: "다음" }));

  fireEvent.click(screen.getByRole("checkbox", { name: "신청 정보 수집 및 이용에 동의합니다" }));
  fireEvent.click(screen.getByRole("button", { name: "신청서 제출" }));
  expect(await screen.findByRole("heading", { name: "신청서를 제출했어요" })).toBeVisible();
  const requestBody = String(submit.mock.calls[0][1]?.body);
  expect(JSON.parse(requestBody).answers.insurance).toBe(insuranceAnswer);
  expect(requestBody).not.toContain("000000-0000000");
  expect(requestBody).not.toContain("residentNumber");
});

const baseInsuranceKey = { spki: "synthetic", keyId: "a".repeat(64), retainedUntil: "2027-01-31T14:59:59.000Z" };

function openPublishedInsuranceStep({ insuranceKey, insuranceUnavailable }: {
  insuranceKey?: insuranceCrypto.InsurancePublicKey;
  insuranceUnavailable?: boolean;
}) {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  render(<RetreatApplicationForm intake={{ retreatId: "sample", formId: "sample" }}
    insuranceKey={insuranceKey} insuranceUnavailable={insuranceUnavailable} />);
  fireEvent.click(screen.getByRole("button", { name: "신청서 작성하기" }));
  fillStudentInformation();
  fireEvent.click(screen.getByRole("checkbox", { name: "학생 휴대전화 없음" }));
  fireEvent.change(screen.getByRole("textbox", { name: "보호자 연락처" }), { target: { value: "01000000000" } });
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  return within(screen.getByRole("form", { name: "보험·기타" }));
}

function openEncryptedInsuranceStep(insuranceKey: insuranceCrypto.InsurancePublicKey) {
  const insurance = openPublishedInsuranceStep({ insuranceKey });
  fireEvent.click(insurance.getByRole("radio", { name: "신청합니다" }));
  return {
    number: insurance.getByRole("textbox", { name: "주민등록번호" }),
    agree: insurance.getByRole("radio", { name: "동의합니다." }),
    decline: insurance.getByRole("radio", { name: "동의하지 않습니다." }),
    next: insurance.getByRole("button", { name: "다음" }),
  };
}

it("보험 번호를 받을 수 없는 신규 양식은 보험 미신청으로 다음 단계에 갈 수 있다", () => {
  const insurance = openPublishedInsuranceStep({ insuranceUnavailable: true });
  expect(insurance.queryByRole("radio", { name: "신청합니다" })).not.toBeInTheDocument();
  expect(insurance.queryByRole("textbox", { name: /주민등록번호/ })).not.toBeInTheDocument();
  fireEvent.click(insurance.getByRole("radio", { name: "신청하지 않습니다" }));
  fireEvent.click(insurance.getByRole("button", { name: "다음" }));
  expect(screen.getByRole("button", { name: "신청서 제출" })).toBeVisible();
});

it.each([
  { order: "동의부터", insurer: undefined, consentFirst: true },
  { order: "번호부터", insurer: "가상 보험사", consentFirst: false },
])("보험 신청서에서 $order 진행해도 암호문만 전송한다", async ({ insurer, consentFirst }) => {
  const submit = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ receipt: "TESTCODE" }), { status: 201 }),
  );
  const insuranceKey = { ...baseInsuranceKey, ...(insurer === undefined ? {} : { insurer }) };
  const envelope = { keyId: insuranceKey.keyId, ciphertext: "synthetic-ciphertext", consent: true } as const;
  const encrypt = vi.spyOn(insuranceCrypto, "encryptInsuranceNumber").mockResolvedValue(envelope);
  const { number, agree, decline, next } = openEncryptedInsuranceStep(insuranceKey);
  expect(number).toBeEnabled();
  expect(number).toHaveAccessibleDescription("번호 13자리를 입력하고 동의 여부를 선택해 주세요. 하이픈은 자동으로 들어갑니다.");
  expect(screen.getByRole("textbox", { name: /기타 사항/ })).toHaveAccessibleDescription("행정팀이 알아야 할 정보를 적어주세요.");
  expect(agree).toBeEnabled();
  expect(decline).toBeEnabled();
  const notice = screen.getByText(/일괄 제출합니다/);
  expect(notice).toBeVisible();
  expect(notice).toHaveTextContent(`주민등록번호를 ${insurer ?? "보험사"}에 일괄 제출합니다.`);
  expect(notice).toHaveTextContent("교회 보관 종료일은 2027. 1. 31.입니다.");
  expect(number).toBeRequired();
  if (consentFirst) {
    fireEvent.click(agree);
    expect(agree).toBeChecked();
  }
  fireEvent.change(number, { target: { value: "0000001" } });
  expect(number).toHaveValue("000000-1");
  fireEvent.click(next);
  expect(number).toBeVisible();
  fireEvent.change(number, { target: { value: "0000000000001" } });
  expect(number).toHaveValue("000000-0000001");
  if (!consentFirst) {
    fireEvent.click(next);
    expect(number).toBeVisible();
    fireEvent.click(agree);
  }
  expect(agree).toBeChecked();

  fireEvent.change(number, { target: { value: "0000000000002" } });
  expect(agree).toBeChecked();
  expect(encrypt).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(next);
  expect(screen.queryByText("000000-0000002")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: "신청 정보 수집 및 이용에 동의합니다" }));
  fireEvent.click(screen.getByRole("button", { name: "신청서 제출" }));
  expect(await screen.findByRole("heading", { name: "신청서를 제출했어요" })).toBeVisible();
  expect(encrypt).toHaveBeenCalledWith("000000-0000002", insuranceKey, { retreatId: "sample", formId: "sample", id: expect.any(String) });
  const sent = String(submit.mock.calls[0][1]?.body);
  expect(JSON.parse(sent).insurance).toEqual(envelope);
  expect(sent).not.toContain("000000-0000001");
  expect(sent).not.toContain("000000-0000002");
});

it("보험 동의를 거절하면 번호를 지우고 보험 번호 없이 제출한다", async () => {
  const submit = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ receipt: "TESTCODE" }, { status: 201 }));
  const encrypt = vi.spyOn(insuranceCrypto, "encryptInsuranceNumber");
  const { number, agree, decline, next } = openEncryptedInsuranceStep(baseInsuranceKey);

  fireEvent.change(number, { target: { value: "0000000000001" } });
  fireEvent.click(decline);
  expect(number).toHaveValue("");
  expect(number).toBeDisabled();
  expect(agree).toBeEnabled();
  expect(decline).toBeChecked();

  fireEvent.click(agree);
  expect(number).toBeEnabled();
  fireEvent.change(number, { target: { value: "0000001" } });
  expect(number).toHaveValue("000000-1");
  expect(decline).toBeEnabled();
  fireEvent.click(decline);
  expect(number).toHaveValue("");
  fireEvent.click(next);
  expect(screen.getByText("개인정보 미동의 · 가입 불가")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: "신청 정보 수집 및 이용에 동의합니다" }));
  fireEvent.click(screen.getByRole("button", { name: "신청서 제출" }));
  expect(await screen.findByRole("heading", { name: "신청서를 제출했어요" })).toBeVisible();
  expect(encrypt).not.toHaveBeenCalled();
  const sent = String(submit.mock.calls[0][1]?.body);
  expect(JSON.parse(sent).answers.insurance).toBe("no");
  expect(JSON.parse(sent).insurance).toBeUndefined();
  expect(sent).not.toContain("000000-0000001");
});

it.each([
  { choice: "동의합니다.", result: "신청", declined: false },
  { choice: "동의하지 않습니다.", result: "개인정보 미동의 · 가입 불가", declined: true },
])("보험 미리보기에서 $choice 선택을 확인하고 제출할 수 있다", ({ choice, result, declined }) => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  render(<RetreatApplicationForm intake={null} paymentAccount="예시 은행 계좌" />);

  fireEvent.click(screen.getByRole("button", { name: "신청서 미리보기" }));
  const information = screen.getByRole("form", { name: "기본 정보·연락처" });
  expect(within(screen.getByRole("list", { name: "신청 단계" })).getAllByRole("listitem")).toHaveLength(3);
  fillStudentInformation();

  fireEvent.click(within(information).getByRole("checkbox", { name: "학생 휴대전화 없음" }));
  const guardianPhone = within(information).getByRole("textbox", { name: "보호자 연락처" });
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(guardianPhone).toBeInvalid();
  expect(information).toBeInTheDocument();

  fireEvent.change(guardianPhone, { target: { value: "01000000000" } });
  fireEvent.click(screen.getByRole("button", { name: "다음" }));

  const insurance = screen.getByRole("form", { name: "보험·기타" });
  expect(within(insurance).queryByRole("textbox", { name: "주민등록번호" })).not.toBeInTheDocument();
  fireEvent.click(within(insurance).getByRole("radio", { name: "신청합니다" }));
  expect(within(insurance).getByText("개인정보 수집 동의 안내")).toBeInTheDocument();
  expect(within(insurance).getByRole("textbox", { name: "주민등록번호" })).toBeRequired();
  fireEvent.click(within(insurance).getByRole("radio", { name: "신청하지 않습니다" }));
  expect(within(insurance).queryByRole("textbox", { name: "주민등록번호" })).not.toBeInTheDocument();
  expect(within(insurance).queryByRole("group", { name: "주소, 개인정보 수집 및 이용 동의" })).not.toBeInTheDocument();
  fireEvent.click(within(insurance).getByRole("radio", { name: "신청합니다" }));
  const consent = within(insurance).getByRole("group", { name: "주소, 개인정보 수집 및 이용 동의" });
  const numberField = within(insurance).getByRole("textbox", { name: "주민등록번호" });
  fireEvent.change(numberField, { target: { value: "0000000000000" } });
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(insurance).toBeInTheDocument();
  fireEvent.click(within(consent).getByRole("radio", { name: choice }));
  if (declined) {
    expect(numberField).toBeDisabled();
    expect(numberField).toHaveValue("");
  } else {
    fireEvent.change(numberField, { target: { value: "000000-0000001" } });
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(numberField).toBeInvalid();
    expect(insurance).toBeInTheDocument();
    fireEvent.change(numberField, { target: { value: "0000000000000" } });
  }
  fireEvent.click(screen.getByRole("button", { name: "다음" }));

  const review = screen.getByRole("form", { name: "제출 확인" });
  expect(within(review).getByText(result, { exact: true })).toBeInTheDocument();
  expect(within(review).queryByText("0000000000000")).not.toBeInTheDocument();
  expect(within(review).getByRole("heading", { name: "회비 납부 방법" })).toBeVisible();
  expect(within(review).getByText("예시 은행 계좌")).toBeVisible();
  expect(within(review).getByText("111양현서")).toBeVisible();
  expect(within(review).getByText("111예시학생")).toBeVisible();
  fireEvent.click(within(review).getByRole("checkbox", { name: "신청 정보 수집 및 이용에 동의합니다" }));
  fireEvent.click(within(review).getByRole("button", { name: "제출 미리보기" }));
  expect(screen.getByRole("heading", { name: "제출 흐름을 확인했어요" })).toBeInTheDocument();
});
