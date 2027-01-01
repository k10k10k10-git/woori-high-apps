/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MealCountData, Retreat } from "@/lib/types";

const mock = vi.hoisted(() => ({ mealCount: vi.fn(), save: vi.fn(), toast: vi.fn() }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: mock.toast, uiConfirm: async () => true }) }));
vi.mock("@/lib/db", () => {
  const silent = () => () => {};
  return {
    subscribeToMealCount: (_id: string, callback: unknown) => { mock.mealCount(callback); return () => {}; },
    saveMealCount: mock.save, getParticipants: vi.fn(), getCellColors: vi.fn(), getTeachers: vi.fn(),
    subscribeToParticipants: silent, subscribeToTeachers: silent, subscribeToPartialAttendances: silent,
    subscribeToRetreatStudentsByYear: silent, subscribeToRetreatPeriods: silent,
  };
});
import MealCountTab from "./MealCountTab";

const counts = (patch: object = {}) => ({ staff: 1, teacher: 2, minister: 3, student: 4, extra: 5, ...patch });
const lunch = { id: "m1", date: "2027-01-08", name: "점심" };
const dinner = { id: "m2", date: "2027-01-08", name: "저녁" };
const send = (data: MealCountData | null) => act(() => mock.mealCount.mock.calls.at(-1)![0](data));
const field = (name: string) => screen.getByRole<HTMLInputElement>("spinbutton", { name });
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const open = () => render(<MealCountTab retreat={{ id: "r", name: "가상 수련회", year: 2027 } as Retreat} />);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("입력 중에 늦게 온 구독 값은 고친 칸을 덮지 않고, 고치지 않은 칸에는 반영된다", async () => {
  open();
  send({ base: counts(), meals: [lunch] });
  type("학생 인원", "40");
  send({ base: counts({ student: 9, teacher: 20 }), extraLabel: "촬영", meals: [lunch, dinner] });
  expect(field("학생 인원").value).toBe("40");
  expect(field("교사 인원").value).toBe("20");
  expect(screen.getByLabelText<HTMLInputElement>("기타 인원 설명").value).toBe("촬영");
  mock.save.mockResolvedValue(undefined);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "저장" })));
  // 노드 전체를 저장하므로, 남이 바꾼 칸도 새 값으로 담겨야 지워지지 않는다.
  expect(mock.save).toHaveBeenCalledWith("r", expect.objectContaining({ base: counts({ student: 40, teacher: 20 }), extraLabel: "촬영", meals: [lunch, dinner] }));
  expect(screen.getByRole("button", { name: "저장됨" })).toBeDisabled();
});

it("입력하지 않았으면 구독 값을 그대로 보이고 저장할 것이 없다", () => {
  open();
  send({ base: counts() });
  send({ base: counts({ student: 9 }) });
  expect(field("학생 인원").value).toBe("9");
  expect(screen.getByRole("button", { name: "저장됨" })).toBeDisabled();
});

it("같은 목록에서 내가 지운 끼니·고친 조정과 남이 더한 것을 함께 살린다", () => {
  open();
  const adjustment = { id: "a1", type: "후발" as const, label: "금 저녁", counts: counts(), mealId: "m2" };
  send({ base: counts(), meals: [lunch, dinner], adjustments: [adjustment] });
  fireEvent.click(screen.getByRole("button", { name: /점심 삭제/ }));
  fireEvent.change(screen.getByLabelText("조정 그룹 이름"), { target: { value: "내 이름" } });
  send({ base: counts(), meals: [lunch, dinner, { id: "m3", date: "2027-01-09", name: "아침" }], adjustments: [adjustment, { ...adjustment, id: "a2", label: "남의 조정" }] });
  expect(screen.queryByRole("button", { name: /점심 삭제/ })).toBeNull();
  expect(screen.getByRole("button", { name: /아침 삭제/ })).toBeInTheDocument();
  expect(screen.getAllByLabelText<HTMLInputElement>("조정 그룹 이름").map((input) => input.value)).toEqual(["내 이름", "남의 조정"]);
});

it("저장이 거부돼 화면 값이 되돌려져도 입력은 남는다", async () => {
  open();
  send({ base: counts() });
  type("학생 인원", "40");
  let reject: (error: Error) => void = () => {};
  mock.save.mockReturnValue(new Promise((_, no) => { reject = no; }));
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  send({ base: counts({ student: 40 }) }); // 즉시 반영
  send({ base: counts() }); // 거부돼 되돌림
  await act(async () => reject(new Error("denied")));
  expect(field("학생 인원").value).toBe("40");
  expect(screen.getByRole("button", { name: "저장" })).toBeEnabled();
});

it("저장하는 사이 더 입력한 값은 저장이 끝나도 남아 다시 저장할 수 있다", async () => {
  open();
  send({ base: counts() });
  type("학생 인원", "40");
  let done: () => void = () => {};
  mock.save.mockReturnValue(new Promise<void>((yes) => { done = yes; }));
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  send({ base: counts({ student: 40 }) });
  type("학생 인원", "41");
  await act(async () => done());
  expect(field("학생 인원").value).toBe("41");
  expect(screen.getByRole("button", { name: "저장" })).toBeEnabled();
});
