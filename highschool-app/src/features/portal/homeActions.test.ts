import { describe, expect, it } from "vitest";
import { buildHomeActions, homeActionDayLabel } from "./homeActions";

describe("공유 캘린더 기반 홈 할 일", () => {
  it("완료 일정은 제외하고 지난 미완료 준비는 다가오는 일정 뒤에 둔다", () => {
    const actions = buildHomeActions([
      { id: "late", title: "늦은 준비", date: "2026-08-10", kind: "retreat", editable: true },
      { id: "done", title: "완료", date: "2026-08-09", kind: "retreat", editable: true, done: true },
      { id: "future", title: "다음 모임", date: "2026-08-12", kind: "semester" },
    ], "2026-08-11");
    expect(actions.map((item) => item.title)).toEqual(["다음 모임", "늦은 준비"]);
    expect(actions[1]).toMatchObject({ urgency: "overdue", meta: "공유 준비 · 수련회 행정 · 기한 지남" });
    expect(actions.map((item) => item.dayLabel)).toEqual(["D-1", "D+1"]);
  });

  it("지난 일정이 개수 제한보다 많아도 오늘 일정을 가리지 않고, 지난 일정은 최근 것부터 둔다", () => {
    const late = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ id: `late-${day}`, title: `지난 준비 ${day}`, date: `2026-08-0${day}`, kind: "main" as const, editable: true }));
    const actions = buildHomeActions([...late, { id: "today", title: "오늘 준비", date: "2026-08-11", kind: "main", editable: true }], "2026-08-11");
    expect(actions).toHaveLength(6);
    expect(actions.slice(0, 2).map((item) => item.title)).toEqual(["오늘 준비", "지난 준비 7"]);
  });

  it("1박 2일 일정의 둘째 날은 진행 중으로 표시한다", () => {
    const actions = buildHomeActions([
      { id: "overnight", date: "2026-10-23", endDate: "2026-10-24", title: "철야기도회", kind: "semester", href: "/semester/2026-2" },
    ], "2026-10-24");
    expect(actions[0]).toMatchObject({ title: "철야기도회", urgency: "today", dayLabel: "D-Day", href: "/semester/2026-2" });
  });

  it("공유 참고 항목과 실제 업무 링크를 구분하며 원래 날짜와 경로를 유지한다", () => {
    const actions = buildHomeActions([
      { id: "shared", date: "2026-10-16", title: "함께 확인할 준비", kind: "main", editable: true },
      { id: "session", date: "2026-10-16", title: "학기 모임", kind: "semester", href: "/operations/semesters/2026-2/overview" },
    ], "2026-10-16");
    expect(actions.find((item) => item.id === "shared")).toMatchObject({ date: "2026-10-16", meta: "공유 준비 · 고등부 메인", href: undefined });
    expect(actions.find((item) => item.id === "session")).toMatchObject({ date: "2026-10-16", meta: "공유 일정 · 훈련·사역팀", href: "/operations/semesters/2026-2/overview" });
  });

  it("예정·당일·지난 일정을 D-숫자, D-Day, D+숫자로 표시한다", () => {
    expect(homeActionDayLabel({ date: "2026-08-29" }, "2026-08-21")).toBe("D-8");
    expect(homeActionDayLabel({ date: "2026-08-21" }, "2026-08-21")).toBe("D-Day");
    expect(homeActionDayLabel({ date: "2026-08-18" }, "2026-08-21")).toBe("D+3");
  });
});

it("휴강 공지는 달력에 남아 있어도 해야 할 업무로 표시하지 않는다", () => {
  expect(buildHomeActions([{ id: "holiday", title: "휴강", date: "2026-10-10", kind: "semester", noticeOnly: true }], "2026-10-05")).toEqual([]);
});
