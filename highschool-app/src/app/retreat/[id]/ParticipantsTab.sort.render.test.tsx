/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const people = {
  a: { name: "나학생", gender: "여", bu: "2부", grade: 1, class: 2, studentId: "a", phone: "010-0000-0003", registeredAt: "2026. 6. 21 오전 9:24:18" },
  b: { name: "가학생", gender: "남", bu: "1부", grade: 3, class: 10, studentId: "b", phone: "", registeredAt: "2026. 6. 20 오후 10:55:55" },
  c: { name: "다학생", gender: "남", bu: "1부", grade: 3, class: 9, studentId: "c", phone: "010-0000-0001", registeredAt: "2026. 6. 22 오전 12:05:00" },
};
vi.mock("@/lib/db", () => ({
  getParticipantsWithContacts: () => Promise.resolve(people),
  // 가학생·다학생만 출석부와 반이 다르다.
  getRetreatStudentsByYear: () => Promise.resolve({
    a: { id: "a", name: "나학생", buNum: 2, grade: 1, class: 2 },
    b: { id: "b", name: "가학생", buNum: 1, grade: 3, class: 4 },
    c: { id: "c", name: "다학생", buNum: 1, grade: 3, class: 1 },
    d: { id: "d", name: "후기일", buNum: 2, grade: 1, class: 1 },
    e: { id: "e", name: "후기이", buNum: 1, grade: 2, class: 1 },
  }),
  getSyncDuplicates: () => Promise.resolve([]),
  hasDifferentContact: () => false,
  subscribeToParticipantsWithContacts: () => () => {},
  subscribeToRetreatStudentsByYear: () => () => {},
  subscribeToCellColors: (_id: string, next: (colors: unknown) => void) => { next({ d: "blue", e: "orange" }); return () => {}; },
}));
vi.mock("@/lib/useIsDesktop", () => ({ useIsDesktop: () => true }));
vi.mock("./BackupRestoreButton", () => ({ default: () => null }));

import ParticipantsTab from "./ParticipantsTab";

afterEach(cleanup);

async function open() {
  render(<ParticipantsTab responseSource={{ kind: "application", sheet: { id: "form", title: "가상 신청서" } }}
    retreat={{ id: "camp", name: "가상 수련회", year: 2026, createdAt: 1, sheetId: "", sheetGid: "", groupCount: 0 }} />);
  await screen.findByText("신청자 정보");
  const table = (header: string) => screen.getByRole("columnheader", { name: header }).closest("table")!;
  const press = (root: HTMLElement, header: string) => fireEvent.click(within(root).getByRole("button", { name: header }));
  const names = (root: HTMLElement) => [...root.querySelectorAll("tbody tr")].map(row => row.textContent!.match(/[가나다]학생|후기[일이]/)![0]);
  return { table, press, names };
}

it("전체 명단은 제목 칸을 누를 때마다 그 항목으로 정렬하고 다시 누르면 거꾸로 한다", async () => {
  const { table, press, names } = await open();
  const roster = table("신청일시");
  expect(names(roster)).toEqual(["가학생", "나학생", "다학생"]);
  press(roster, "부");
  expect(names(roster)).toEqual(["다학생", "가학생", "나학생"]); // 1부 3-9, 1부 3-10, 2부
  expect(within(roster).getByRole("columnheader", { name: "부" })).toHaveAttribute("aria-sort", "ascending");
  expect(within(roster).getByRole("columnheader", { name: "이름" })).toHaveAttribute("aria-sort", "none");
  press(roster, "부");
  expect(names(roster)).toEqual(["나학생", "다학생", "가학생"]);
  press(roster, "학년/반");
  expect(names(roster)).toEqual(["나학생", "다학생", "가학생"]);
  press(roster, "신청일시"); // 첫 누름은 최근 신청부터
  expect(names(roster)).toEqual(["다학생", "나학생", "가학생"]);
  press(roster, "학생 연락처"); // 없는 번호는 마지막
  expect(names(roster)).toEqual(["다학생", "나학생", "가학생"]);
  press(roster, "학생 연락처");
  expect(names(roster)).toEqual(["나학생", "다학생", "가학생"]);
});

it("불일치·후기 신청자 표도 각각 따로 정렬한다", async () => {
  const { table, press, names } = await open();
  const mismatch = table("불일치 항목");
  const late = table("상태");
  expect(names(mismatch)).toEqual(["가학생", "다학생"]);
  press(mismatch, "출석부 DB (실제)");
  expect(names(mismatch)).toEqual(["다학생", "가학생"]);
  expect(names(late)).toEqual(["후기이", "후기일"]);
  press(late, "부서");
  expect(names(late)).toEqual(["후기이", "후기일"]);
  press(late, "부서");
  expect(names(late)).toEqual(["후기일", "후기이"]);
  expect(names(table("신청일시"))).toEqual(["가학생", "나학생", "다학생"]);
});
