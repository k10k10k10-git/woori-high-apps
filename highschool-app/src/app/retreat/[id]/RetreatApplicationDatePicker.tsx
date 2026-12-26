"use client";

import { useId, useRef, useState } from "react";
import { CalendarBlank, CaretLeft, CaretRight } from "@phosphor-icons/react";
import { formatApplicationDates, readApplicationDateRange, readApplicationDates } from "@/features/retreatApplication/dates";
import { DAYS_OF_WEEK, getCalendarCells, toYMD } from "@/lib/dateFormat";

function dateLabel(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

export default function RetreatApplicationDatePicker({ initialValue = "", name = "dates", label = "일정", single = false }: {
  initialValue?: string;
  name?: string;
  label?: string;
  single?: boolean;
}) {
  const calendarId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useState(initialValue);
  const [pendingStart, setPendingStart] = useState("");
  const range = single ? null : readApplicationDateRange(value);
  const [month, setMonth] = useState(() => {
    const initial = range?.[0] ?? readApplicationDates(initialValue)?.[0];
    return initial ? new Date(`${initial}T00:00:00`) : new Date();
  });
  const [open, setOpen] = useState(false);
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const start = pendingStart || range?.[0];
  const end = pendingStart ? undefined : range?.[1];
  const summary = pendingStart ? `${formatApplicationDates(pendingStart)} ~ 종료일 선택` : formatApplicationDates(value);

  function selectDate(date: string) {
    if (single) {
      setValue(value === date ? "" : date);
      closeCalendar();
      return;
    }
    if (!pendingStart) {
      setPendingStart(date);
      return;
    }
    setValue([pendingStart, date].sort().join("~"));
    setPendingStart("");
  }

  function changeMonth(offset: number) {
    setMonth(current => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  function closeCalendar() {
    setOpen(false);
    setPendingStart("");
    trigger.current?.focus();
  }

  return <fieldset className="space-y-2" onKeyDown={event => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      closeCalendar();
    }
  }}>
    <legend className="block text-[19px] font-semibold">{label}</legend>
    <input type="hidden" name={name} value={pendingStart ? "" : value} />
    <button ref={trigger} type="button" className="input flex items-center justify-between gap-2 text-left"
      aria-label={single ? `${label} 선택` : `${label} 날짜 선택`} aria-describedby={summary ? `${calendarId}-summary` : undefined}
      aria-expanded={open} aria-controls={open ? calendarId : undefined}
      onClick={() => open ? closeCalendar() : setOpen(true)}>
      <span id={`${calendarId}-summary`} className="min-w-0 truncate">{summary || (single ? "날짜 선택" : "시작일 ~ 종료일")}</span>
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
      {!single && <p aria-live="polite" className="text-sm text-[var(--color-text-secondary)]">
        {pendingStart ? "종료일을 선택해 주세요." : "시작일을 누른 뒤 종료일을 선택해 주세요."}
      </p>}
      <div className="grid grid-cols-7 gap-1 text-center">
        {DAYS_OF_WEEK.map(day => <span key={day} aria-hidden="true" className="py-1 text-xs font-semibold">{day}</span>)}
        {getCalendarCells(year, monthIndex).map((day, index) => {
          if (day === null) return <span key={`blank-${index}`} aria-hidden="true" />;
          const date = toYMD(new Date(year, monthIndex, day));
          const endpoint = single ? value === date : date === start || date === end;
          const inside = !!(start && end && start < date && date < end);
          return <button type="button" key={date} aria-label={dateLabel(date)}
            aria-pressed={endpoint || inside}
            className={`h-10 rounded-md text-sm font-semibold ${endpoint
              ? "bg-[var(--color-primary)] text-[var(--color-primary-contrast)]"
              : inside ? "bg-[var(--color-success-bg)] text-[var(--color-success)]"
                : "hover:bg-[var(--color-surface-hover)]"}`} onClick={() => selectDate(date)}>{day}</button>;
        })}
      </div>
      {!single && !range && value && <p className="text-sm text-[var(--color-text-secondary)]">
        기존 일정은 {formatApplicationDates(value)}입니다. 시작일과 종료일을 고르면 새 일정으로 바뀝니다.
      </p>}
      {!single && <button type="button" className="btn-secondary" disabled={!!pendingStart || !value} onClick={closeCalendar}>완료</button>}
    </section>}
  </fieldset>;
}
