/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import StaffView from "./StaffView";
import type { IguardStaff } from "@/features/iguard/lib/types";

const base = { role: "조스탭", corps: "본대", programTeam: "등록", worship: true, adminStatus: "전참" } as const;
const staff: IguardStaff[] = [
  { ...base, id: "match", name: "일치" },
  { ...base, id: "role", name: "다른 역할", role: "진행" },
  { ...base, id: "corps", name: "다른 대열", corps: "후발대" },
  { ...base, id: "program", name: "다른 프로그램팀", programTeam: "안내" },
  { ...base, id: "worship", name: "찬양팀 외", worship: undefined },
  { ...base, id: "attendance", name: "부분 참석", adminStatus: "부분참" },
  { id: "empty", name: "미입력 스탭", programTeam: " " },
];

function selectFilter(label: string, option: string) {
  const select = screen.getByRole("combobox", { name: label });
  const choice = within(select).getByRole<HTMLOptionElement>("option", { name: option });
  fireEvent.change(select, { target: { value: choice.value } });
}

it("다섯 기준을 함께 적용하고 전체 보기로 한 번에 해제한다", () => {
  render(<StaffView retreatId="test" staff={staff} />);
  expect(screen.getByRole("status")).toHaveTextContent("표시 7명 / 전체 7명");

  selectFilter("역할별", "조스탭");
  selectFilter("본대 여부", "본대");
  selectFilter("프로그램팀", "등록");
  selectFilter("찬양팀", "찬양팀");
  selectFilter("참석", "전참");
  expect(screen.getByRole("status")).toHaveTextContent("표시 1명 / 전체 7명");
  expect(within(screen.getByRole("table")).getByRole("cell", { name: "일치" })).toBeInTheDocument();

  selectFilter("참석", "부분참");
  expect(within(screen.getByRole("table")).getByRole("cell", { name: "부분 참석" })).toBeInTheDocument();
  selectFilter("본대 여부", "후발대");
  expect(screen.getByText("선택한 조건에 맞는 스탭이 없습니다.")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("표시 0명 / 전체 7명");

  fireEvent.click(screen.getByRole("button", { name: "전체 보기" }));
  expect(screen.getByRole("status")).toHaveTextContent("표시 7명 / 전체 7명");
  expect(screen.getAllByRole("combobox").map(select => (select as HTMLSelectElement).value)).toEqual(["", "", "", "", ""]);
});

it("선택지가 명단에서 사라져도 필터를 유지하고 비어 있는 값을 구분한다", () => {
  const { rerender } = render(<StaffView retreatId="test" staff={staff} />);
  selectFilter("프로그램팀", "미입력");
  selectFilter("찬양팀", "찬양팀 아님");
  expect(within(screen.getByRole("table")).getByRole("cell", { name: "미입력 스탭" })).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("표시 1명 / 전체 7명");

  rerender(<StaffView retreatId="test" staff={staff.filter(member => member.id !== "empty")} />);
  expect(screen.getByRole("combobox", { name: "프로그램팀" })).toHaveDisplayValue("미입력");
  expect(screen.getByRole("status")).toHaveTextContent("표시 0명 / 전체 6명");
});
