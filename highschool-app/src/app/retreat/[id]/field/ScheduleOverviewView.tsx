"use client";

import type { IguardScheduleBlock } from "@/features/iguard/lib/types";
import { buildScheduleOverview, OVERVIEW_SLOT_MINUTES } from "@/features/iguard/lib/scheduleOverview";
import { timeRangeLabel } from "@/features/iguard/lib/scheduleTime";

const SLOT_HEIGHT = 44;
const MINUTE_HEIGHT = SLOT_HEIGHT / OVERVIEW_SLOT_MINUTES;
const SLOT_GRID = `repeating-linear-gradient(to bottom, transparent 0 ${SLOT_HEIGHT - 1}px, var(--color-border) ${SLOT_HEIGHT - 1}px ${SLOT_HEIGHT}px)`;

export default function ScheduleOverviewView({ schedule }: { schedule: IguardScheduleBlock[] }) {
  if (!schedule.length) return <div className="card empty-note">등록된 시간 블록이 없습니다.</div>;

  const { slots, days, unplaced } = buildScheduleOverview(schedule);
  const columns = ["5rem", ...days.map(({ laneCount }) => `minmax(${Math.max(190, laneCount * 156)}px,1fr)`)];
  return (
    <section className="space-y-3">
      {slots.length > 0 && (
        <div className="card overflow-x-auto" tabIndex={0} role="region" aria-label="일차별 30분 시간표">
          <div className="grid w-max min-w-full text-sm" style={{ gridTemplateColumns: columns.join(" ") }}>
            <div className="table-header sticky left-0 z-10 border-b border-slate-200 px-3 py-3 font-semibold">시각</div>
            {days.map(({ day }) => (
              <h2 key={day} id={`overview-day-${day}`} className="table-header border-b border-l border-slate-200 px-3 py-3 font-semibold">{day}일차</h2>
            ))}
            <div className="sticky left-0 z-10 bg-slate-50" aria-hidden="true">
              {slots.map(time => (
                <div key={time} className="border-b border-slate-200 px-3 py-2 font-mono text-xs text-slate-600" style={{ height: SLOT_HEIGHT }}>{time}</div>
              ))}
            </div>
            {days.map(({ day, blocks }) => (
              <ul
                key={day}
                aria-labelledby={`overview-day-${day}`}
                className="relative m-0 list-none border-l border-slate-200 p-0"
                style={{ backgroundImage: SLOT_GRID }}
              >
                {blocks.map(({ block, offset, duration, lane, laneCount }) => (
                  <li
                    key={block.id}
                    title={`${block.label} · ${timeRangeLabel(block)}`}
                    className="absolute box-border flex items-center overflow-hidden px-0.5"
                    style={{
                      top: offset * MINUTE_HEIGHT + 1,
                      height: duration * MINUTE_HEIGHT - 2,
                      left: `${lane / laneCount * 100}%`,
                      width: `${100 / laneCount}%`,
                    }}
                  >
                    <div className={`flex h-full w-full min-w-0 gap-x-2 rounded-md border border-[var(--tone-accent-line)] bg-[var(--tone-accent-soft)] px-2 ${duration < OVERVIEW_SLOT_MINUTES ? "items-center justify-between" : "flex-col py-0.5"}`}>
                      <span className="min-w-0 truncate font-semibold text-slate-900">{block.label}</span>
                      <span className="shrink-0 whitespace-nowrap font-mono text-xs text-slate-600">{timeRangeLabel(block)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      )}
      {unplaced.length > 0 && (
        <div className="card p-3 text-sm">
          <h2 className="mb-1 font-semibold">시작 시각을 확인할 일정</h2>
          <ul className="space-y-1">
            {unplaced.map(block => <li key={block.id}>{block.day}일차 · {block.label} · {timeRangeLabel(block) || "시간 미입력"}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
