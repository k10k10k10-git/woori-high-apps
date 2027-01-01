/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import { badgeCardsHtml, fitBadgeRoutePages, type BadgeCardData } from "./badgeCard";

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
  return new DOMParser().parseFromString(badgeCardsHtml(cards, "합성 <수련회>", 2027), "text/html");
}

it("식사와 집회를 같은 명찰 인쇄 페이지에 두고 열 조와 두 구역마다 줄을 바꾼다", () => {
  const print = parsePrint([card]);
  const pages = [...print.querySelectorAll(".badge-page")];
  expect(pages.map(page => page.querySelector("h1")?.textContent)).toEqual([
    "호차·동승 / GBS 장소", "식사·집회 이동", "1일차 일정", "2일차 일정", "3일차 일정",
  ]);
  expect(pages.map(page => page.querySelector("header strong")?.textContent)).toEqual(Array(5).fill(card.staffName));
  expect(pages[0].querySelector(".badge-bus tbody tr")?.textContent).toContain("동승 & 스탭");
  expect(pages[0].querySelector(".badge-gbs-grid")?.textContent).toContain("1층 A <회의실>");
  expect([...pages[1].querySelectorAll("h2")].map(heading => heading.textContent)).toEqual(["식사 이동", "집회 이동"]);
  const [meals, seating] = pages[1].querySelectorAll(".badge-route");
  expect(meals.querySelector("tbody th")?.textContent).toBe("1일차 저녁");
  expect([...meals.querySelectorAll(".badge-route-line")].map(line => line.textContent)).toEqual([
    "1조 → 2조 → 3조 → 4조 → 5조 → 6조 → 7조 → 8조 → 9조 → 10조", "→ 11조",
  ]);
  expect([...seating.querySelectorAll(".badge-route-line")].map(line => line.textContent)).toEqual([
    "1조 · 2조 / 3조 /", "미배정 / 4조 · 5조 /", "6조",
  ]);
  expect([...pages[2].querySelectorAll(".badge-assignment")].map(cell => cell.textContent)).toEqual(["정문 안내 <동편>", "대기실 확인"]);
  expect(pages[3].querySelector(".badge-time")?.textContent).toBe("24:30~25:30");
  expect(pages[4].querySelector("tbody th")?.textContent).toBe("퇴소");
  expect(print.querySelector("회의실, 동편, 스탭, 수련회")).toBeNull();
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

it("한 쪽을 넘는 식사·집회 표에만 인쇄 배율을 적용한다", () => {
  const print = parsePrint([card, card]);
  const [normal, long] = print.querySelectorAll<HTMLElement>(".badge-route-page");
  vi.spyOn(normal, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 760, 760, 900));
  vi.spyOn(long, "getBoundingClientRect").mockImplementation(() => {
    const scale = Number(long.style.getPropertyValue("--badge-route-scale"));
    return new DOMRect(0, 760, 760, 1350 * scale);
  });
  fitBadgeRoutePages(print);
  expect(normal.style.getPropertyValue("--badge-route-scale")).toBe("1");
  expect(long.style.getPropertyValue("--badge-route-scale")).toBe("0.8");
  expect(print.querySelector(".badge-measure-page")).toBeNull();
});
