/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LeaderCueManageView from "./LeaderCueManageView";

const mocks = vi.hoisted(() => ({ update: vi.fn(), print: vi.fn(), toast: vi.fn() }));
vi.mock("@/features/iguard/lib/db", () => ({ updateIguardScheduleBlock: mocks.update }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: mocks.toast }) }));
vi.mock("@/lib/exportUtils", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/exportUtils")>(),
  printAsPDF: mocks.print,
}));

const briefing = { id: "a", day: 1, start: "9:00", end: "09:30", label: "등록" };
const closing = { id: "b", day: 2, start: "10:00", label: "마침", leaderNote: "조원에게 귀가 시간을 알려주세요.", detail: "스탭 공지" };

function openDocument() {
  return new DOMParser().parseFromString(screen.getByTitle("조장 큐싯 출력 문서").getAttribute("srcdoc") ?? "", "text/html");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.print.mockReturnValue(true);
  mocks.update.mockResolvedValue(undefined);
});
afterEach(cleanup);

it("작성한 안내가 없으면 출력 버튼을 비활성화한다", () => {
  render(<LeaderCueManageView retreatId="test" retreatName="합성 수련회" schedule={[briefing]} />);
  for (const name of ["인쇄 미리보기", "PDF 저장", "인쇄"]) {
    expect(screen.getByRole("button", { name })).toBeDisabled();
  }
});

it("미리보기와 인쇄가 같은 문서를 사용하고 미저장 안내의 줄바꿈과 글자를 보존한다", () => {
  render(<LeaderCueManageView retreatId="test" retreatName="합성 <수련회>" schedule={[closing, briefing]} />);
  const text = "<strong>등록부스 앞 집합</strong>\n조원 출석 확인";
  fireEvent.change(screen.getByRole("textbox", { name: /등록 조장 안내/ }), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "인쇄 미리보기" }));

  const document = openDocument();
  expect(document.querySelector(".leader-cue-retreat")?.textContent).toBe("합성 <수련회>");
  expect([...document.querySelectorAll("h2")].map(day => day.textContent)).toEqual(["1일차", "2일차"]);
  expect(document.querySelector(".leader-cue-note")?.textContent).toBe(text);
  expect(document.querySelector("strong")).toBeNull();
  expect(document.body.textContent).not.toContain("스탭 공지");
  expect(mocks.update).not.toHaveBeenCalled();

  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "인쇄" }));
  const [printed, title] = mocks.print.mock.calls[0];
  expect(screen.getByTitle("조장 큐싯 출력 문서").getAttribute("srcdoc")).toContain(printed);
  expect(title).toBe("합성 <수련회> 조장 큐싯");
  fireEvent.click(dialog.getByRole("button", { name: "PDF 저장" }));
  expect(dialog.getByText(/대상을 ‘PDF로 저장’으로 선택/)).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "PDF 저장 창 열기" }));
  expect(mocks.print).toHaveBeenNthCalledWith(2, printed, title);
});

it("입력에서 벗어날 때는 원래처럼 안내만 저장한다", () => {
  render(<LeaderCueManageView retreatId="test" retreatName="합성 수련회" schedule={[briefing]} />);
  const field = screen.getByRole("textbox", { name: /등록 조장 안내/ });
  fireEvent.change(field, { target: { value: "  조원과 함께 이동  " } });
  fireEvent.blur(field);
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith("test", "a", { leaderNote: "조원과 함께 이동" });
});
