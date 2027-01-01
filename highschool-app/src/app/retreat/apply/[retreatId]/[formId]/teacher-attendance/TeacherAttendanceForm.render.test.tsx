/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as insuranceCrypto from "@/features/retreatApplication/insuranceCrypto";
import TeacherAttendanceForm from "./TeacherAttendanceForm";

const details = {
  retreatName: "2027 고등부 겨울수련회", title: "예시 수련회", scripture: "예시 성구",
  dates: "2027-01-29~2027-01-31", venue: "예시 장소", address: "예시 주소",
};
const formId = "1da65b73-de74-470d-8122-be84e854ad6f";
const insuranceKey = { spki: "fixture", keyId: "a".repeat(64), retainedUntil: "2027-01-31T14:59:59.999Z" };

beforeEach(() => { vi.spyOn(window, "scrollTo").mockImplementation(() => {}); });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  ["자차 이용", "자차 출발지"],
  ["카풀 필요", "카풀 출발지"],
])("%s의 출발지와 보험 동의를 확인하고 전송 오류 후 같은 암호문으로 다시 제출한다", async (travel, departureLabel) => {
  const encrypted = { keyId: insuranceKey.keyId, ciphertext: "synthetic-ciphertext", consent: true } as const;
  const encrypt = vi.spyOn(insuranceCrypto, "encryptInsuranceNumber").mockResolvedValue(encrypted);
  const send = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ submitted: true }, { status: 201 }));
  render(<TeacherAttendanceForm retreatId="sample" formId={formId} details={details} open insuranceKey={insuranceKey} />);

  fireEvent.click(screen.getByRole("button", { name: "교사 참석 확인 작성하기" }));
  expect(screen.queryByRole("group", { name: /부분 참석 날짜/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "성함" }), { target: { value: "예시교사" } });
  fireEvent.click(screen.getByRole("radio", { name: "부분 참석" }));
  const date = screen.getByRole("radio", { name: "1월 30일(토) 오전 이후" });
  const time = screen.getByRole("textbox", { name: /출발 시간/ });
  expect(date).toBeRequired();
  expect(time).toBeRequired();
  fireEvent.click(date);
  fireEvent.change(time, { target: { value: "토요일 오후" } });
  expect(screen.queryByRole("textbox", { name: /출발지/ })).not.toBeInTheDocument();
  const travelChoice = screen.getByRole("radio", { name: travel });
  expect(travelChoice).toBeRequired();
  fireEvent.click(travelChoice);
  const place = screen.getByRole("textbox", { name: new RegExp(departureLabel) });
  expect(place).toBeRequired();
  fireEvent.change(place, { target: { value: "  " } });
  fireEvent.submit(place.closest("form")!);
  expect(screen.getByRole("alert")).toHaveTextContent("출발지를 모두 입력해 주세요.");
  fireEvent.change(place, { target: { value: "예시역" } });
  if (travel === "자차 이용") {
    const yes = screen.getByRole("radio", { name: "가능합니다" });
    expect(yes).toBeRequired();
    expect(screen.getByRole("radio", { name: "불가능합니다" })).toBeRequired();
    fireEvent.submit(yes.closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("카풀 운영 가능 여부를 선택해 주세요.");
    fireEvent.click(yes);
    const seats = screen.getByRole("spinbutton", { name: /탑승 가능 인원/ });
    expect(seats).toBeRequired();
    fireEvent.submit(seats.closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("탑승 가능 인원을 1명 이상 입력해 주세요.");
    fireEvent.change(seats, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("radio", { name: "불가능합니다" }));
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    fireEvent.click(yes);
  } else {
    expect(screen.queryByRole("radio", { name: "가능합니다" })).not.toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole("button", { name: "다음" }));

  fireEvent.change(screen.getByRole("textbox", { name: /자녀 참석 여부/ }), { target: { value: "2명" } });
  const number = screen.getByRole("textbox", { name: "여행자보험 주민등록번호" });
  fireEvent.change(number, { target: { value: "0000000000001" } });
  expect(number).toHaveValue("000000-0000001");
  fireEvent.click(screen.getByRole("radio", { name: "동의합니다." }));
  expect(number).toBeRequired();
  fireEvent.click(screen.getByRole("button", { name: "다음" }));

  const form = screen.getByRole("form", { name: "제출 확인" });
  expect(form).toHaveTextContent("토요일 오후");
  expect(form).toHaveTextContent(departureLabel);
  expect(form).toHaveTextContent("예시역");
  expect(form).not.toHaveTextContent("000000-0000001");
  fireEvent.submit(form);
  expect(await screen.findByRole("alert")).toHaveTextContent("잠시 후 다시 시도해 주세요.");
  expect(form).toHaveTextContent("토요일 오후");
  fireEvent.submit(form);
  expect(await screen.findByRole("heading", { name: "참석 응답을 제출했습니다." })).toBeVisible();
  expect(send.mock.calls.map(([url]) => url)).toEqual([
    "/api/retreat-applications/teacher-attendance", "/api/retreat-applications/teacher-attendance",
  ]);
  expect(send.mock.calls[0][1]?.body).toBe(send.mock.calls[1][1]?.body);
  expect(send.mock.calls[0][1]?.body).not.toContain("000000-0000001");
  expect(encrypt).toHaveBeenCalledExactlyOnceWith("000000-0000001", insuranceKey, {
    id: expect.any(String), retreatId: "sample", formId, kind: "teacher",
  });
  expect(JSON.parse(send.mock.calls[0][1]?.body as string)).toEqual({
    id: expect.any(String), retreatId: "sample", formId, insurance: encrypted,
    answers: {
      name: "예시교사", status: "부분참", partialDate: "2027-01-30", departureTime: "토요일 오후",
      travel, departurePlace: "예시역", childrenCount: "2", insuranceConsent: true,
      ...(travel === "자차 이용" ? { carpoolAvailable: true, carpoolSeats: 3 } : {}),
    },
  });
});

it.each([true, false])("보험 미동의 또는 접수 불가 시 번호 없이 제출한다 (보험 접수 가능 %s)", async available => {
  const encrypt = vi.spyOn(insuranceCrypto, "encryptInsuranceNumber");
  const send = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ submitted: true }, { status: 201 }));
  render(<TeacherAttendanceForm retreatId="sample" formId={formId} details={details} open insuranceKey={available ? insuranceKey : undefined} />);
  fireEvent.click(screen.getByRole("button", { name: "교사 참석 확인 작성하기" }));
  fireEvent.change(screen.getByRole("textbox", { name: "성함" }), { target: { value: "예시교사" } });
  fireEvent.click(screen.getByRole("radio", { name: "전체 참석" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));

  if (available) {
    fireEvent.click(screen.getByRole("radio", { name: "동의합니다." }));
    const number = screen.getByRole("textbox", { name: "여행자보험 주민등록번호" });
    fireEvent.change(number, { target: { value: "0000000000001" } });
    fireEvent.click(screen.getByRole("radio", { name: "동의하지 않습니다." }));
    expect(number).toBeDisabled();
    expect(number).toHaveValue("");
  } else {
    expect(screen.queryByRole("textbox", { name: "여행자보험 주민등록번호" })).not.toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.submit(screen.getByRole("form", { name: "제출 확인" }));
  expect(await screen.findByRole("heading", { name: "참석 응답을 제출했습니다." })).toBeVisible();
  expect(encrypt).not.toHaveBeenCalled();
  const payload = JSON.parse(send.mock.calls[0][1]?.body as string);
  expect(payload.answers.insuranceConsent).toBe(false);
  expect(payload).not.toHaveProperty("insurance");
});
