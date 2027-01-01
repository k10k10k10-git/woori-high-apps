import { describe, expect, it } from "vitest";
import { buildScheduleOverview } from "./scheduleOverview";
import type { IguardScheduleBlock } from "./types";

function block(day: number, start: string, end?: string): IguardScheduleBlock {
  return { id: `${day}-${start}`, day, start, end, label: "일정" };
}

describe("일차별 30분 시간표", () => {
  it("가장 이른 시작부터 같은 30분 슬롯을 만들고 일정의 분 단위 위치는 보존한다", () => {
    const grid = buildScheduleOverview([
      block(1, "07:10", "07:40"),
      block(1, "08:00", "08:20"),
      block(2, "07:10", "08:45"),
      block(3, "07:40", "08:10"),
    ]);
    expect(grid.slots).toEqual(["07:10", "07:40", "08:10", "08:40"]);
    expect(grid.days.map(day => day.blocks.map(({ offset, duration }) => [offset, duration]))).toEqual([
      [[0, 30], [50, 20]], [[0, 95]], [[30, 30]],
    ]);
  });

  it("같은 일차에서 일정이 겹쳐도 모두 배치하고, 끝이 열린 일정과 24시 이후에도 같은 눈금을 쓴다", () => {
    const grid = buildScheduleOverview([
      block(1, "23:50", "25:00"),
      block(1, "24:00", "24:10"),
      block(1, "25:00", "25:35"),
      block(2, "24:00", "~"),
      block(2, "24:40"),
    ]);
    expect(grid.slots).toEqual(["23:50", "24:20", "24:50", "25:20"]);
    expect(grid.days[0].blocks.map(({ lane }) => lane)).toEqual([0, 1, 0]);
    expect(grid.days[0].blocks.map(({ laneCount }) => laneCount)).toEqual([2, 2, 1]);
    expect(grid.days[1].blocks.map(({ offset, duration }) => [offset, duration])).toEqual([[10, 40], [50, 30]]);
  });

  it("시작 시각을 해석할 수 없는 일정은 눈금을 밀지 않고 별도로 보존한다", () => {
    const needsTime = block(2, "");
    expect(buildScheduleOverview([needsTime])).toMatchObject({ slots: [], unplaced: [needsTime] });
    expect(buildScheduleOverview([])).toEqual({ days: [], slots: [], unplaced: [] });
  });
});
