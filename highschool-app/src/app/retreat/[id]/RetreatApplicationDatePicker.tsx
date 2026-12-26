"use client";

import { useId, useRef, useState } from "react";
import { CalendarBlank, CaretLeft, CaretRight } from "@phosphor-icons/react";
import { formatApplicationDates, readApplicationDates } from "@/features/retreatApplication/dates";
import { DAYS_OF_WEEK, getCalendarCells, toYMD } from "@/lib/dateFormat";

function dateLabel(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

export default function RetreatApplicationDatePicker({ initialValue = "", max, name = "dates", label = "일정", multiple = true }: {
  initialValue?: string;
  max: number;
  name?: string;
  label?: string;
  multiple?: boolean;
}) {
  const calendarId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [dates, setDates] = useState(() => readApplicationDates(initialValue));
  const [month, setMonth] = useState(() => dates?.[0] ? new Date(`${dates[0]}T00:00:00`) : new Date());
  const [open, setOpen] = useState(false);
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const value = dates?.join(",") ?? initialValue;
  const isFull = multiple && dates !== null && !!dates.length && value.length + 11 > max;
  const summary = dates && dates.length > 3
    ? `${formatApplicationDates(dates.slice(0, 3).join(","))} 외 ${dates.length - 3}일`
    : formatApplicationDates(value);

  function toggle(date: string) {
    setDates(current => {
      if (current?.includes(date)) return current.filter(day => day !== date);
      if (!multiple) return [date];
      const next = [...(current ?? []), date].sort();
      return next.join(",").length <= max ? next : current;
    });
    if (!multiple) closeCalendar();
  }

  function changeMonth(offset: number) {
    setMonth(current => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  function closeCalendar() {
    setOpen(false);
    trigger.current?.focus();
  }

  return <fieldset className="space-y-2" onKeyDown={event => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      closeCalendar();
    }
  }}>
    <legend className="block text-[19px] font-semibold">{label}</legend>
    <input type="hidden" name={name} value={value} />
    <button ref={trigger} type="button" className="input flex items-center justify-between gap-2 text-left"
      aria-label={multiple ? `${label} 날짜 선택` : `${label} 선택`} aria-describedby={summary ? `${calendarId}-summary` : undefined}
      aria-expanded={open} aria-controls={open ? calendarId : undefined}
      onClick={() => setOpen(value => !value)}>
      <span id={`${calendarId}-summary`} className="min-w-0 truncate">{summary || "날짜 선택"}</span>
      <CalendarBlank aria-hidden="true" className="shrink-0" size={20} />
    </button>
    {open && <section id={calendarId} aria-label={`${label} 달력`}
      className="w-full max-w-sm space-y-3 rounded-xl border border-[var(--color-border)] p-3">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="btn-secondary justify-center px-2" aria-label="이전 달" onClick={() => changeMonth(-1)}>
          <CaretLeft aria-hidden="true" size={18} />
        </button>
        <strong aria-live="polite">{year}년 {monthIndex + 1}월</strong>
        <button type="button" className="btn-secondary justify-center px-2" aria-label="다음 달" onClick={() => changeMonth(1)}>
          <CaretRight aria-hidden="true" size={18} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {DAYS_OF_WEEK.map(day => <span key={day} aria-hidden="true" className="py-1 text-xs font-semibold">{day}</span>)}
        {getCalendarCells(year, monthIndex).map((day, index) => {
          if (day === null) return <span key={`blank-${index}`} aria-hidden="true" />;
          const date = toYMD(new Date(year, monthIndex, day));
          const selected = dates?.includes(date) ?? false;
          return <button type="button" key={date} aria-label={dateLabel(date)}
            aria-pressed={selected} disabled={isFull && !selected}
            className={`h-10 rounded-md text-sm font-semibold disabled:opacity-40 ${selected
              ? "bg-[var(--color-primary)] text-[var(--color-primary-contrast)]"
              : "hover:bg-[var(--color-surface-hover)]"}`} onClick={() => toggle(date)}>{day}</button>;
        })}
      </div>
      {dates === null && <p className="text-sm text-[var(--color-text-secondary)]">
        기존 일정은 {initialValue}입니다. 날짜를 선택하면 새 일정으로 바뀝니다.
      </p>}
      {multiple && !!dates?.length && <ul aria-label="선택한 날짜" className="max-h-32 overflow-y-auto flex flex-wrap gap-1.5">
        {dates.map(date => <li key={date}>
          <button type="button" className="btn-secondary btn-sm" aria-label={`${dateLabel(date)} 선택 해제`} onClick={() => {
            toggle(date);
            trigger.current?.focus();
          }}>
            {formatApplicationDates(date)} <span aria-hidden="true">×</span>
          </button>
        </li>)}
      </ul>}
      {isFull && <p role="status" className="text-sm">선택할 수 있는 날짜 수에 도달했습니다.</p>}
      {multiple && <button type="button" className="btn-secondary" onClick={closeCalendar}>완료</button>}
    </section>}
  </fieldset>;
}
