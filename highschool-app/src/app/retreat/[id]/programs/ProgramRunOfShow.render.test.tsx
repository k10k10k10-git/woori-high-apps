/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { RetreatProgramPost } from "@/lib/types";
import { ProgramBlockOrder, ProgramBlockSummary } from "./ProgramRunOfShow";

afterEach(cleanup);

it("한 줄에 순서·이름·시간·장소·준비 상태를 함께 보여준다", () => {
  const post = { id: "p1", name: "보물 찾기", duration: "20분", place: "운동장", testStatus: "testing" } as RetreatProgramPost;
  render(<details><ProgramBlockSummary post={post} index={1} items={[]} roles={[]} /></details>);
  for (const text of ["02", "보물 찾기", "20분", "운동장", "담당 미정", "테스트 중 · 물품 0"]) expect(screen.getByText(text)).toBeInTheDocument();
});

it("첫 줄과 마지막 줄, 저장 중에는 넘어서는 이동을 막는다", () => {
  const onMove = vi.fn();
  const view = render(<ProgramBlockOrder name="보물 찾기" index={0} count={2} busy={false} onMove={onMove} />);
  expect(screen.getByRole("button", { name: "보물 찾기 한 칸 위로" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "보물 찾기 한 칸 아래로" }));
  expect(onMove).toHaveBeenCalledExactlyOnceWith(1);
  view.rerender(<ProgramBlockOrder name="보물 찾기" index={1} count={2} busy={false} onMove={onMove} />);
  expect(screen.getByRole("button", { name: "보물 찾기 한 칸 아래로" })).toBeDisabled();
  view.rerender(<ProgramBlockOrder name="보물 찾기" index={0} count={2} busy onMove={onMove} />);
  expect(screen.getByRole("button", { name: "보물 찾기 한 칸 아래로" })).toBeDisabled();
});
