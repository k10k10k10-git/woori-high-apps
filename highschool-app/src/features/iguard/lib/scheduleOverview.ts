import type { IguardScheduleBlock } from "@/features/iguard/lib/types";
import { toMinutes } from "@/features/iguard/lib/scheduleTime";

export const OVERVIEW_SLOT_MINUTES = 30;
const MIN_BLOCK_MINUTES = 15;

function timeLabel(minutes: number): string {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  return `${hours}:${String(minutes % 60).padStart(2, "0")}`;
}

/** 전체 일차가 같은 30분 눈금을 쓰고, 일정의 시간은 분 단위로 배치한다. */
export function buildScheduleOverview(schedule: IguardScheduleBlock[]) {
  const dayNumbers = [...new Set(schedule.map(block => block.day))].sort((a, b) => a - b);
  const timedBlocks = schedule.flatMap(block => {
    const start = toMinutes(block.start);
    return start === null ? [] : [{ block, start }];
  }).sort((a, b) => a.start - b.start);
  const startMinute = timedBlocks[0]?.start ?? 0;
  let endMinute = startMinute;

  const days = dayNumbers.map(day => {
    const entries = timedBlocks.filter(({ block }) => block.day === day);
    let laneEnds: number[] = [];
    let overlapEnd = 0;
    const placements = entries.map(({ block, start }) => {
      const explicitEnd = toMinutes(block.end);
      const end = explicitEnd !== null && explicitEnd > start
        ? explicitEnd
        : entries.find(entry => entry.start > start)?.start ?? start + OVERVIEW_SLOT_MINUTES;
      const displayEnd = Math.max(end, start + MIN_BLOCK_MINUTES);
      if (start >= overlapEnd) laneEnds = [];
      const availableLane = laneEnds.findIndex(laneEnd => laneEnd <= start);
      const lane = availableLane === -1 ? laneEnds.length : availableLane;
      laneEnds[lane] = displayEnd;
      overlapEnd = Math.max(overlapEnd, displayEnd);
      endMinute = Math.max(endMinute, displayEnd);
      return { block, offset: start - startMinute, duration: displayEnd - start, lane, overlapLanes: laneEnds };
    });
    const blocks = placements.map(({ overlapLanes, ...placement }) => ({ ...placement, laneCount: overlapLanes.length }));
    return { day, blocks, laneCount: Math.max(1, ...blocks.map(block => block.laneCount)) };
  });

  const slots = Array.from({ length: Math.ceil((endMinute - startMinute) / OVERVIEW_SLOT_MINUTES) }, (_, index) =>
    timeLabel(startMinute + index * OVERVIEW_SLOT_MINUTES),
  );
  return { days, slots, unplaced: schedule.filter(block => toMinutes(block.start) === null) };
}
