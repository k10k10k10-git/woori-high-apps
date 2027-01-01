/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import ScheduleView from "./ScheduleView";

const mocks = vi.hoisted(() => ({
  addBlock: vi.fn().mockResolvedValue("block"), updateBlock: vi.fn().mockResolvedValue(undefined),
  addSegment: vi.fn().mockResolvedValue("transition"), setMovement: vi.fn().mockResolvedValue("move"),
  updateMovement: vi.fn().mockResolvedValue(undefined), toast: vi.fn(),
}));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: mocks.toast }) }));
vi.mock("@/features/iguard/lib/db", () => ({
  saveIguardScheduleBlock: mocks.addBlock, updateIguardScheduleBlock: mocks.updateBlock,
  saveIguardSegment: mocks.addSegment, setIguardSegmentMovement: mocks.setMovement,
  updateIguardMovementById: mocks.updateMovement,
}));
vi.mock("./ScheduleStaffRoster", () => ({ default: () => null }));
vi.mock("./ScheduleCueSheetImport", () => ({ default: () => null }));

const props = {
  retreatId: "retreat", retreatName: "가상 수련회", staff: [{ id: "staff", name: "가상 스탭" }],
  posts: [{ id: "post", name: "강당 입구" }], movements: [], movementRecords: [], buses: [], groups: [], segments: [],
};

it("빈 큐싯에서 일차를 고르고 시간·이름만으로 연달아 일정을 추가한다", async () => {
  render(<ScheduleView {...props} schedule={[]} />);
  fireEvent.click(screen.getByRole("button", { name: "2일차 0" }));
  fireEvent.click(screen.getByRole("button", { name: /일정 추가/ }));
  const form = screen.getByRole("form", { name: "일정 추가" });
  expect(within(form).getByLabelText("일차")).toHaveValue("2");
  fireEvent.change(within(form).getByLabelText("시작"), { target: { value: "17:40" } });
  fireEvent.change(within(form).getByLabelText("종료"), { target: { value: "19:30" } });
  fireEvent.change(within(form).getByLabelText("일정 이름"), { target: { value: "저녁 식사" } });
  fireEvent.submit(form);
  await waitFor(() => expect(within(form).getByLabelText("시작")).toHaveValue(""));
  expect(mocks.addBlock).toHaveBeenCalledWith("retreat", expect.objectContaining({ day: 2, start: "17:40", end: "19:30", label: "저녁 식사", meal: true }));
  expect(within(form).getByLabelText("일차")).toHaveValue("2");
});

it("일정 카드에서 시간 없는 할 일, 공통 담당, 이동 구간을 입력한다", async () => {
  render(<ScheduleView {...props}
    schedule={[{ id: "block", day: 1, start: "17:40", label: "저녁 식사", owner: "정문 안내: 가상 스탭" }]}
    segments={[{ id: "default", blockId: "block", order: 0, label: "전체" }]}
  />);
  const card = screen.getByRole("button", { name: /17:40.*저녁 식사/ });
  expect(card).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(card);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "저녁 식사 내용 1번째 할 일" }), { target: { value: "식사 동선 대기" } });
  fireEvent.keyDown(screen.getByRole("textbox", { name: "저녁 식사 내용 1번째 할 일" }), { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(mocks.updateBlock).toHaveBeenCalledWith("retreat", "block", { detail: "식사 동선 대기" }));

  fireEvent.click(screen.getByText("기존 담당 메모"));
  expect(screen.getByLabelText("저녁 식사 담당")).toHaveValue("정문 안내: 가상 스탭");
  fireEvent.click(screen.getByRole("button", { name: /담당 추가/ }));
  const duty = screen.getByRole("form", { name: "동선 추가" });
  fireEvent.change(within(duty).getByLabelText("포스트"), { target: { value: "post" } });
  fireEvent.change(within(duty).getByLabelText("담당", { exact: true }), { target: { value: "staff:staff" } });
  fireEvent.change(within(duty).getByLabelText("식사 구분"), { target: { value: "후밥" } });
  fireEvent.submit(duty);
  await waitFor(() => expect(mocks.setMovement).toHaveBeenCalledWith("retreat", expect.objectContaining({ segmentId: "default", postId: "post", staffId: "staff", round: "후밥" })));
  fireEvent.click(screen.getByRole("button", { name: /이동 구간 추가/ }));
  const segment = screen.getByRole("form", { name: "이동 구간 추가" });
  fireEvent.change(within(segment).getByLabelText("새 구간 이름"), { target: { value: "강당 → 식당" } });
  fireEvent.submit(segment);
  await waitFor(() => expect(mocks.addSegment).toHaveBeenCalledWith("retreat", expect.objectContaining({ blockId: "block", label: "강당 → 식당", order: 1 })));
});

it("누른 동선만 그 자리에서 수정하고 지운 식사 구분을 저장한다", async () => {
  render(<ScheduleView {...props}
    schedule={[{ id: "block", day: 1, start: "17:40", label: "저녁 식사" }]}
    segments={[{ id: "segment", blockId: "block", order: 1, label: "강당 → 식당" }]}
    movementRecords={[{ id: "movement", blockId: "block", segmentId: "segment", postId: "post", staffId: "staff", round: "후밥" }]}
  />);
  fireEvent.click(screen.getByRole("button", { name: /저녁 식사/ }));
  const row = screen.getByRole("button", { name: /강당 입구.*가상 스탭.*후밥/ });
  fireEvent.click(row);
  const edit = screen.getByRole("form", { name: "동선 수정" });
  fireEvent.change(within(edit).getByLabelText("식사 구분"), { target: { value: "" } });
  fireEvent.submit(edit);
  await waitFor(() => expect(mocks.updateMovement).toHaveBeenCalledWith("retreat", "movement", expect.objectContaining({ round: null })));
  await waitFor(() => expect(row).toHaveAttribute("aria-expanded", "false"));
});
