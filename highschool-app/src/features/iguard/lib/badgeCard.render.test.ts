/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { badgeCardsHtml, layoutBadgePrintSheets, type BadgeCardData } from "./badgeCard";

const groupLabels = Array.from({ length: 11 }, (_, index) => `${index + 1}조`);
const card: BadgeCardData = {
  staffId: "staff-a",
  staffName: "합성 <스탭 A>",
  buses: [{ day: 1, busNo: 2, groups: ["1조", "2조"], companions: ["동승 & 스탭"] }],
  gbs: [{ groups: ["1조"], place: "1층 A <회의실>" }, { groups: ["11조"], place: "2층 B" }],
  meals: [{ label: "1일차 저녁", groups: groupLabels }],
  seating: [{ label: "1일차 개회예배", zones: [], zoneGroups: [["1조", "2조"], ["3조"], [], ["4조", "5조"], ["6조"]] }],
  timeline: [
    { day: 1, time: "08:00~09:00", label: "등록", assignments: ["정문 안내 <동편>", "대기실 확인"] },
    { day: 2, time: "24:30~25:30", label: "야간 점검", assignments: [] },
    { day: 3, time: "10:00", label: "퇴소", assignments: ["정리"] },
  ],
  assignedRooms: [],
  unmatchedAreaDetails: [],
};

function parsePrint(cards: BadgeCardData[]) {
  document.body.innerHTML = badgeCardsHtml(cards, "합성 <수련회>", 2027);
  return document;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it("식사와 집회를 같은 명찰 인쇄 페이지에 두고 열 조와 두 구역마다 줄을 바꾼다", () => {
  const print = parsePrint([card]);
  const pages = [...print.querySelectorAll(".badge-page")];
  expect(pages.map(page => page.querySelector("h1")?.textContent)).toEqual([
    "호차·동승 / GBS 장소", "식사·집회 이동", "1일차 일정", "2일차 일정", "3일차 일정",
  ]);
  expect(pages.map(page => page.querySelector("header strong")?.textContent)).toEqual(Array(5).fill(card.staffName));
  expect(pages[0].querySelector(".badge-bus tbody tr")?.textContent).toContain("동승 & 스탭");
  expect(pages[0].querySelector(".badge-gbs")?.textContent).toContain("1층 A <회의실>");
  expect([...pages[1].querySelectorAll("caption")].map(heading => heading.textContent)).toEqual(["식사 이동", "집회 이동"]);
  const [meals, seating] = pages[1].querySelectorAll("table");
  expect(meals.querySelector("tbody strong")?.textContent).toBe("1일차 저녁");
  expect([...meals.querySelectorAll(".badge-meal-line")].map(line => line.textContent)).toEqual([
    "1조→2조→3조→4조→5조→6조→7조→8조→9조→10조→", "11조",
  ]);
  expect([...seating.querySelectorAll(".badge-route-line")].map(line => line.textContent)).toEqual([
    "1조\u200a·\u200a2조 / 3조 /", "미배정 / 4조\u200a·\u200a5조 /", "6조",
  ]);
  expect([...pages[2].querySelectorAll(".badge-assignment")].map(cell => cell.textContent)).toEqual(["정문 안내 <동편>", "대기실 확인"]);
  expect(pages[3].querySelector(".badge-time")?.textContent).toBe("24:30~25:30");
  expect(pages[4].querySelector("tbody th")?.textContent).toBe("퇴소");
  expect(print.querySelector("회의실, 동편, 스탭, 수련회")).toBeNull();
});

it("일차 일정 인쇄에서 시간을 두 줄로 두고 현재 일차를 반복하는 제목만 줄인다", () => {
  const timeline = [
    { day: 2, time: "09:00~12:00", label: "둘째날 오전 프로그램", assignments: [] },
    { day: 2, time: "16:00~18:00", label: "2일차 · 오후 프로그램", assignments: [] },
    { day: 2, time: "24:30~27:00", label: "둘째 날 간식 및 취침", assignments: [] },
    { day: 2, time: "27:00~", label: "첫날 프로그램 정리", assignments: [] },
    { day: 3, time: "10:00", label: "셋째날 폐회예배", assignments: [] },
  ];
  const print = parsePrint([{ ...card, timeline }]);
  expect([...print.querySelectorAll(".badge-timeline tbody th")].map(cell => cell.textContent)).toEqual([
    "오전 프로그램", "오후 프로그램", "간식 및 취침", "첫날 프로그램 정리", "폐회예배",
  ]);
  expect([...print.querySelectorAll(".badge-time")].map(cell => cell.innerHTML)).toEqual([
    "09:00<br>~12:00", "16:00<br>~18:00", "24:30<br>~27:00", "27:00~", "10:00",
  ]);
});

it("전체 인쇄에서는 스탭별 순서를 유지하고 일정이 빈 일차와 추가 일차도 인쇄한다", () => {
  const second = {
    ...card, staffId: "staff-b", staffName: "합성 스탭 B", buses: [], gbs: [], meals: [], seating: [],
    timeline: [{ day: 4, time: "10:00", label: "추가 일정", assignments: [] }],
  };
  const pages = [...parsePrint([card, second]).querySelectorAll(".badge-page")];
  expect(pages).toHaveLength(11);
  expect(pages[4].querySelector("header strong")?.textContent).toBe(card.staffName);
  expect(pages[5].querySelector("header strong")?.textContent).toBe(second.staffName);
  expect(pages[5].textContent).toContain("배정된 호차 없음");
  expect(pages[6].textContent).toContain("등록된 이동 순서 없음");
  expect(pages[7].textContent).toContain("등록된 일정 없음");
  expect(pages[10].textContent).toContain("추가 일정");
});

it.each([[3, false], [4, true]])("일정 %i행에 여백을 줄여야 하는지 판단하고 한 장에 배치한다", (count, compact) => {
  const timeline = Array.from({ length: count }, (_, index) => ({
    day: 2, time: "09:00~09:30", label: `일정 ${index + 1}`, assignments: [],
  }));
  const print = parsePrint([{ ...card, timeline }]);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("badge-page")) return new DOMRect(0, 0, 396, 559);
    const timelineRows = this.querySelectorAll(".badge-timeline tbody tr").length;
    const rowHeight = this.querySelector(".badge-timeline-compact") ? 125 : 130;
    return new DOMRect(0, 40, 358, timelineRows * rowHeight);
  });
  layoutBadgePrintSheets(print);
  const tables = [...print.querySelectorAll(".badge-timeline")];
  expect(tables).toHaveLength(1);
  expect(tables[0].classList.contains("badge-timeline-compact")).toBe(compact);
  expect([...tables[0].querySelectorAll("tbody th")].map(row => row.textContent)).toEqual(timeline.map(row => row.label));
  expect((tables[0].parentElement as HTMLElement).style.zoom).toBeFalsy();
});

it("긴 일정은 이어지는 카드에 남기고 A4 한 면에 최대 네 장을 배치한다", () => {
  const timeline = Array.from({ length: 5 }, (_, index) => ({
    day: 2, time: "09:00", label: `일정 ${index + 1}`, assignments: [],
  }));
  const print = parsePrint([{ ...card, timeline }]);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("badge-page")) return new DOMRect(0, 0, 396, 559);
    const timelineRows = this.querySelectorAll(".badge-timeline tbody tr").length;
    return new DOMRect(0, 40, 358, timelineRows * 200);
  });
  layoutBadgePrintSheets(print);
  const sheets = [...print.querySelectorAll(".badge-sheet")];
  expect(sheets.map(sheet => sheet.children.length)).toEqual([4, 3]);
  expect(print.querySelector(".badge-timeline-compact")).toBeNull();
  expect([...print.querySelectorAll(".badge-timeline tbody th")].map(row => row.textContent)).toEqual(timeline.map(row => row.label));
  const timelinePages = [...print.querySelectorAll(".badge-timeline")].map(table => table.closest(".badge-page")!);
  expect(timelinePages.map(page => page.querySelector("h1")?.textContent)).toEqual(["2일차 일정", "2일차 일정 (계속)", "2일차 일정 (계속)"]);
  expect(timelinePages.map(page => page.querySelector("header strong")?.textContent)).toEqual(Array(3).fill(card.staffName));
});
