/** @vitest-environment jsdom */
import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import MovementsView from "./MovementsView";

it("표 아래에 실제 오류, 배정 횟수, 미배치 스탭을 순서대로 표시한다", () => {
  render(<MovementsView
    staff={[{ id: "assigned", name: "배정 스탭" }, { id: "waiting", name: "대기 스탭" }]}
    schedule={[{ id: "check-in", day: 1, start: "09:00", label: "등록" }]}
    posts={[{ id: "entrance", name: "입구 안내" }]}
    movements={[
      { id: "a", staffId: "assigned", blockId: "check-in", postId: "entrance" },
      { id: "b", staffId: "former", blockId: "check-in", postId: "entrance" },
    ]}
  />);

  expect(screen.getAllByRole("heading").map(heading => heading.textContent)).toEqual([
    "동선 매트릭스", "실제 오류 · 1건", "스탭별 동선 배정 횟수", "미배치 스탭 · 1명",
  ]);
  expect(within(screen.getByRole("region", { name: "동선 매트릭스" })).getByRole("table")).toHaveTextContent("입구 안내");
  expect(within(screen.getByRole("region", { name: /실제 오류/ })).getByText(/동선 스탭 ID 불일치/)).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "스탭별 동선 배정 횟수" })).getByText("동선 1회 · 일정 1개")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: /미배치 스탭/ })).getByText("대기 스탭")).toBeInTheDocument();
});
