/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UIProvider } from "@/context/UIContext";
import { eventFields, paymentAccountField, formResponsesPath, retreatFormsPath, retreatFormPath, teacherAttendanceResponsesPath } from "@/features/retreatApplication/forms";
import RetreatApplicationBuilder from "./RetreatApplicationBuilder";

const formId = "1da65b73-de74-470d-8122-be84e854ad6f";
const mock = vi.hoisted(() => ({ listen: vi.fn(), transaction: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/firebase", () => ({ db: {}, auth: { currentUser: { getIdToken: async () => "test-token" } } }));
vi.mock("@/lib/rtdb", () => ({ onValue: mock.listen, ref: (_db: unknown, path: string) => path }));
vi.mock("@/features/activityLog/write", () => ({ auditedRunTransaction: mock.transaction, auditedUpdate: mock.update }));

const initialForm = {
  ...Object.fromEntries([...eventFields, paymentAccountField].map(field => [field.key, `예시 ${field.label}`])),
  firstRegistrationPeriod: "예시 1차 등록기간",
  secondRegistrationPeriod: "예시 2차 등록기간",
  open: false,
  createdAt: 10,
};
let stored: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  stored = { ...initialForm };
  mock.listen.mockImplementation((path, listener) => {
    listener({ val: () => path === retreatFormsPath("sample") ? { [formId]: stored } : {} });
    return () => {};
  });
  mock.transaction.mockImplementation(async (path, update) => {
    expect(path).toBe(retreatFormPath("sample", formId));
    const next = update(stored);
    if (next === undefined) return { committed: false };
    stored = next;
    mock.listen.mock.calls[0][1]({ val: () => ({ [formId]: stored }) });
    return { committed: true };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderBuilder() {
  render(<UIProvider><RetreatApplicationBuilder retreatId="sample" retreatName="예시 수련회" /></UIProvider>);
}

function editTitle(title: string) {
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const form = screen.getByRole("form", { name: "신청서 수정" });
  fireEvent.change(within(form).getByRole("textbox", { name: "제목" }), { target: { value: title } });
  fireEvent.submit(form);
}

function fillRegistrationFees(form: HTMLElement) {
  const fees = within(within(form).getByRole("group", { name: "입금 및 회비" }));
  for (const [label, day, fee] of [["1차", "2027년 1월 25일", "75000"], ["2차", "2027년 1월 29일", "80000"]]) {
    const round = within(fees.getByRole("group", { name: label }));
    fireEvent.click(round.getByRole("button", { name: "마감일 선택" }));
    fireEvent.click(within(round.getByRole("region", { name: "마감일 달력" })).getByRole("button", { name: day }));
    expect(round.queryByRole("region", { name: "마감일 달력" })).not.toBeInTheDocument();
    fireEvent.change(round.getByRole("textbox", { name: "회비 (원)" }), { target: { value: fee } });
  }
}

it("일정과 함께 신청서를 저장하면 교사 참석확인서 링크와 별도 응답표가 생긴다", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 15, 12));
  mock.update.mockImplementationOnce(async (path: string, newForm) => {
    const createdId = path.split("/").at(-1)!;
    mock.listen.mock.calls[0][1]({ val: () => ({ [formId]: stored, [createdId]: newForm }) });
  });
  renderBuilder();
  expect(screen.getByRole("link", { name: "교사 참석확인서 열기" }))
    .toHaveAttribute("href", `/retreat/apply/sample/${formId}/teacher-attendance`);
  const form = screen.getByRole("form", { name: "신청서 만들기" });
  const create = within(form);
  const retreatName = create.getByRole("textbox", { name: "수련회 이름" });
  expect(retreatName).toHaveValue("예시 수련회");
  expect(create.getByRole("textbox", { name: "제목" })).toHaveValue("");
  fireEvent.submit(form);
  expect(screen.getByRole("alert")).toHaveTextContent("달력에서 일정의 시작일과 종료일");
  for (const { key, label } of [...eventFields, paymentAccountField]) {
    if (key !== "dates") fireEvent.change(create.getByLabelText(label), { target: { value: `예시 ${label}` } });
  }
  fireEvent.click(create.getByRole("button", { name: "일정 날짜 선택" }));
  const calendar = within(create.getByRole("region", { name: "일정 달력" }));
  fireEvent.click(calendar.getByRole("button", { name: "2027년 1월 30일" }));
  expect(calendar.getByRole("button", { name: "완료" })).toBeDisabled();
  expect(create.getByRole("button", { name: "일정 날짜 선택" })).toHaveTextContent("2027. 1. 30. ~ 종료일 선택");
  fireEvent.click(calendar.getByRole("button", { name: "다음 달" }));
  fireEvent.click(calendar.getByRole("button", { name: "2027년 2월 2일" }));
  expect(calendar.getByRole("button", { name: "2027년 2월 1일" })).toHaveAttribute("aria-pressed", "true");
  expect(calendar.getByRole("button", { name: "2027년 2월 2일" })).toHaveAttribute("aria-pressed", "true");
  expect(calendar.getByRole("button", { name: "2027년 2월 3일" })).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(calendar.getByRole("button", { name: "완료" }));
  expect(create.getByRole("button", { name: "일정 날짜 선택" })).toHaveTextContent("2027. 1. 30. ~ 2027. 2. 2.");
  fillRegistrationFees(form);
  fireEvent.change(retreatName, { target: { value: "  " } });
  fireEvent.submit(form);
  expect(mock.update).not.toHaveBeenCalled();
  fireEvent.change(retreatName, { target: { value: " 2027 고등부 겨울수련회 " } });
  fireEvent.change(create.getByRole("textbox", { name: "제목" }), { target: { value: "Do you love me?" } });
  const accent = create.getByRole("textbox", { name: "강조 문구" });
  const accentColor = create.getByLabelText("강조 색상");
  expect(accentColor).toHaveValue("#006451");
  fireEvent.change(accent, { target: { value: "different words" } });
  fireEvent.submit(form);
  expect(mock.update).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("제목에 들어 있는 부분을 그대로 입력");
  fireEvent.change(accent, { target: { value: " love me? " } });
  fireEvent.change(accentColor, { target: { value: "#2856ba" } });
  fireEvent.submit(form);

  await waitFor(() => expect(mock.update).toHaveBeenCalledWith(
    expect.stringMatching(/^retreatsPrivate\/sample\/applicationForms\//),
    expect.objectContaining({
      retreatName: "2027 고등부 겨울수련회", title: "Do you love me?", titleAccent: "love me?", titleAccentColor: "#2856ba",
      dates: "2027-01-30~2027-02-02", firstRegistrationDeadline: "2027-01-25", firstRegistrationFee: "75000",
      secondRegistrationDeadline: "2027-01-29", secondRegistrationFee: "80000",
    }),
  ));
  await waitFor(() => expect(screen.getByRole("button", { name: "일정 날짜 선택" })).toHaveTextContent("시작일 ~ 종료일"));
  const createdId = mock.update.mock.calls[0][0].split("/").at(-1);
  const createdForm = within(screen.getByText("Do you love me?").closest("li")!);
  expect(createdForm.getByRole("link", { name: "교사 참석확인서 열기" }))
    .toHaveAttribute("href", `/retreat/apply/sample/${createdId}/teacher-attendance`);
  const nextTitle = screen.getByRole("textbox", { name: "제목" });
  fireEvent.change(nextTitle, { target: { value: "작성 중인 제목" } });
  fireEvent.click(createdForm.getByRole("button", { name: "응답 시트 보기" }));
  const studentTab = screen.getByRole("tab", { name: "학생 응답" });
  const teacherTab = screen.getByRole("tab", { name: "교사 응답" });
  expect(studentTab).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel", { name: "학생 응답" })).toBeVisible();
  expect(screen.queryByRole("tabpanel", { name: "교사 응답" })).not.toBeInTheDocument();
  expect(mock.listen.mock.calls.some(([path]) => path === teacherAttendanceResponsesPath("sample", createdId))).toBe(false);
  fireEvent.keyDown(studentTab, { key: "ArrowRight" });
  expect(teacherTab).toHaveFocus();
  expect(teacherTab).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByRole("tabpanel", { name: "학생 응답" })).not.toBeInTheDocument();
  const teacherListener = mock.listen.mock.calls.find(([path]) => path === teacherAttendanceResponsesPath("sample", createdId))?.[1];
  expect(teacherListener).toBeDefined();
  act(() => teacherListener({ val: () => ({
    [formId]: { name: "예시교사", bu: "1부", status: "부분참", partialSchedule: "토요일 오전", submittedAt: Date.now() },
    "1da65b73-de74-470d-8122-be84e854ad70": {
      name: "카풀교사", status: "부분참", partialDate: "", departureTime: "", travel: "카풀 필요",
      departurePlace: "예시역", childrenCount: "", insuranceConsent: false, submittedAt: Date.now(),
    },
  }) }));
  const teacherPanel = within(screen.getByRole("tabpanel", { name: "교사 응답" }));
  expect(teacherPanel.getByText("예시교사")).toBeVisible();
  // 접은 줄은 한 줄로 잇고, 더보기를 눌러야 항목별로 보인다.
  expect(teacherPanel.getByRole("cell", { name: "카풀 필요 · 예시역 · 보험 미동의" })).toBeInTheDocument();
  expect(teacherPanel.queryByText("출발지")).not.toBeInTheDocument();
  const more = teacherPanel.getByRole("button", { name: "카풀교사 응답 더보기" });
  expect(more).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(more);
  expect(teacherPanel.getByText("출발지").nextElementSibling).toHaveTextContent("예시역");
  expect(teacherPanel.getByText("여행자보험 개인정보 동의").nextElementSibling).toHaveTextContent("미동의");
  expect(teacherPanel.queryByText("출발 시간")).not.toBeInTheDocument();
  expect(teacherPanel.getByRole("button", { name: "예시교사 응답 더보기" })).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(teacherPanel.getByRole("button", { name: "카풀교사 응답 접기" }));
  expect(teacherPanel.queryByText("출발지")).not.toBeInTheDocument();
  expect(teacherPanel.getByRole("region", { name: "교사 참석 응답 표" })).toHaveClass("overflow-auto", "overscroll-contain");
  fireEvent.click(studentTab);
  expect(screen.queryByText("예시교사")).not.toBeInTheDocument();
  expect(within(screen.getByRole("tabpanel", { name: "학생 응답" })).getByRole("region", { name: "시트 데이터" }))
    .toHaveClass("overflow-auto", "overscroll-contain");
  expect(screen.getByRole("textbox", { name: "제목" })).toBe(nextTitle);
  fireEvent.click(createdForm.getByRole("button", { name: "응답 시트 닫기" }));
  expect(screen.getByRole("textbox", { name: "제목" })).toHaveValue("작성 중인 제목");
});

it("레거시 일정에서 선택을 취소하면 복원하고 기간을 저장한 뒤 다시 열면 범위를 표시한다", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 15, 12));
  renderBuilder();
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const edit = screen.getByRole("form", { name: "신청서 수정" });
  expect(within(edit).getByRole("button", { name: "일정 날짜 선택" })).toHaveTextContent("예시 일정");
  fireEvent.click(within(edit).getByRole("button", { name: "일정 날짜 선택" }));
  const firstChoice = within(edit).getByRole("button", { name: "2027년 1월 28일" });
  fireEvent.click(firstChoice);
  fireEvent.keyDown(firstChoice, { key: "Escape" });
  expect(within(edit).getByRole("button", { name: "일정 날짜 선택" })).toHaveTextContent("예시 일정");
  fireEvent.click(within(edit).getByRole("button", { name: "일정 날짜 선택" }));
  const calendar = within(edit).getByRole("region", { name: "일정 달력" });
  fireEvent.click(within(calendar).getByRole("button", { name: "2027년 1월 28일" }));
  fireEvent.click(within(calendar).getByRole("button", { name: "2027년 1월 26일" }));
  expect(within(edit).getByText("예시 1차 등록기간")).toBeVisible();
  fillRegistrationFees(edit);
  fireEvent.submit(edit);
  await waitFor(() => expect(stored.dates).toBe("2027-01-26~2027-01-28"));
  await waitFor(() => expect(screen.getByRole("button", { name: "수정" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const reopened = within(screen.getByRole("form", { name: "신청서 수정" }));
  const firstRound = within(reopened.getByRole("group", { name: "1차" }));
  expect(firstRound.getByRole("button", { name: "마감일 선택" })).toHaveTextContent("2027. 1. 25.");
  expect(firstRound.getByRole("textbox", { name: "회비 (원)" })).toHaveValue("75000");
  fireEvent.click(reopened.getByRole("button", { name: "일정 날짜 선택" }));
  expect(reopened.getByRole("button", { name: "2027년 1월 26일" })).toHaveAttribute("aria-pressed", "true");
  expect(reopened.getByRole("button", { name: "2027년 1월 27일" })).toHaveAttribute("aria-pressed", "true");
  expect(reopened.getByRole("button", { name: "2027년 1월 28일" })).toHaveAttribute("aria-pressed", "true");
});

it("기존 내용을 채워 수정하고 공유 링크와 접수 상태를 유지한다", async () => {
  renderBuilder();
  const href = screen.getByRole("link", { name: "신청서 열기" }).getAttribute("href");
  const create = screen.getByRole("form", { name: "신청서 만들기" });
  fireEvent.change(within(create).getByRole("textbox", { name: "제목" }), { target: { value: "작성 중" } });
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const edit = screen.getByRole("form", { name: "신청서 수정" });
  const title = within(edit).getByRole("textbox", { name: "제목" });
  const retreatName = within(edit).getByRole("textbox", { name: "수련회 이름" });
  expect(title).toHaveValue("예시 제목");
  expect(title).toHaveFocus();
  expect(retreatName).toHaveValue("예시 수련회");
  expect(within(edit).getByText("예시 2차 등록기간")).toBeVisible();
  fireEvent.change(title, { target: { value: "새 제목" } });
  fireEvent.change(retreatName, { target: { value: "2027 겨울수련회" } });
  fireEvent.change(within(edit).getByRole("textbox", { name: "강조 문구" }), { target: { value: "제목" } });
  const color = within(edit).getByLabelText("강조 색상");
  expect(color).toHaveValue("#006451");
  fireEvent.change(color, { target: { value: "#9e3567" } });
  fireEvent.submit(edit);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("신청서 내용을 수정했습니다"));
  expect(stored).toEqual({ ...initialForm, title: "새 제목", retreatName: "2027 겨울수련회", titleAccent: "제목", titleAccentColor: "#9e3567" });
  expect(screen.getByRole("link", { name: "신청서 열기" })).toHaveAttribute("href", href);
  expect(within(create).getByRole("textbox", { name: "제목" })).toHaveValue("작성 중");
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const reopened = screen.getByRole("form", { name: "신청서 수정" });
  expect(within(reopened).getByRole("textbox", { name: "수련회 이름" })).toHaveValue("2027 겨울수련회");
  const reopenedAccent = within(reopened).getByRole("textbox", { name: "강조 문구" });
  expect(reopenedAccent).toHaveValue("제목");
  expect(within(reopened).getByLabelText("강조 색상")).toHaveValue("#9e3567");
  fireEvent.change(reopenedAccent, { target: { value: "" } });
  fireEvent.submit(reopened);
  await waitFor(() => expect(stored.titleAccent).toBe(""));
});

it("다른 관리자가 먼저 수정하면 저장을 중단하고 입력한 내용을 유지한다", async () => {
  renderBuilder();
  stored = { ...stored, retreatName: "다른 관리자가 저장한 수련회" };
  editTitle("내가 수정한 제목");
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("다른 곳에서 신청서가 변경되었거나 삭제되었습니다"));
  expect(screen.getByRole("textbox", { name: "제목" })).toHaveValue("내가 수정한 제목");
  expect(stored.retreatName).toBe("다른 관리자가 저장한 수련회");
  expect(stored.title).toBe("예시 제목");
});

it("포스터를 교체하고 다시 수정할 때 유지하거나 삭제할 수 있다", async () => {
  const newPosterId = "b".repeat(64);
  stored.posterId = "a".repeat(64);
  const upload = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ posterId: newPosterId }, { status: 201 }));
  renderBuilder();
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  let edit = screen.getByRole("form", { name: "신청서 수정" });
  const file = new File(["poster fixture"], "poster.png", { type: "image/png" });
  fireEvent.change(within(edit).getByLabelText("포스터 이미지 선택"), { target: { files: [file] } });
  fireEvent.submit(edit);
  await waitFor(() => expect(stored.posterId).toBe(newPosterId));
  expect(upload).toHaveBeenCalledWith(expect.stringContaining(`?retreatId=sample&formId=${formId}`),
    expect.objectContaining({ method: "POST", body: file }));

  editTitle("제목만 수정");
  await waitFor(() => expect(stored.title).toBe("제목만 수정"));
  expect(stored.posterId).toBe(newPosterId);

  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  edit = screen.getByRole("form", { name: "신청서 수정" });
  fireEvent.click(within(edit).getByRole("checkbox", { name: "기존 포스터 삭제" }));
  fireEvent.submit(edit);
  await waitFor(() => expect(stored).not.toHaveProperty("posterId"));
  expect(upload).toHaveBeenCalledTimes(1);
});

it("삭제 확인 후 목록에서 내리고 기존 응답 경로를 계속 쓴다", async () => {
  stored = { ...initialForm, open: true };
  renderBuilder();
  fireEvent.click(screen.getByRole("button", { name: "삭제" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "취소" }));
  expect(mock.transaction).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "삭제" }));
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("공유 링크가 닫힙니다");
  fireEvent.click(within(dialog).getByRole("button", { name: "확인" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("신청서를 삭제했습니다"));
  expect(stored).toEqual({ ...initialForm, open: false, deleted: true });
  expect(screen.queryByRole("link", { name: "신청서 열기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "교사 참석확인서 열기" })).not.toBeInTheDocument();
  screen.getByText("삭제한 신청서").click();
  fireEvent.click(screen.getByRole("button", { name: "응답 시트 보기" }));
  expect(mock.listen.mock.calls[1][0]).toBe(formResponsesPath("sample", formId));
  expect(screen.getByRole("region", { name: "예시 제목 응답 시트" })).toHaveAttribute("id", `application-response-sheet-${formId}`);
  fireEvent.click(screen.getByRole("button", { name: "응답 시트 닫기" }));
  expect(screen.queryByRole("region", { name: "예시 제목 응답 시트" })).not.toBeInTheDocument();
});
