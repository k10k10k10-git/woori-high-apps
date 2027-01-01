"use client";

import { useRef } from "react";
import { X } from "@phosphor-icons/react";
import { isValidTime } from "@/features/iguard/lib/cueSheet";
import { editScheduleDetail, type ScheduleDetailDraft, type ScheduleDetailGroup } from "@/features/iguard/lib/scheduleDetail";

export default function ScheduleDetailEditor({ label, draft, onChange }: {
  label: string;
  draft: ScheduleDetailDraft;
  onChange: (draft: ScheduleDetailDraft) => void;
}) {
  const addButton = useRef<HTMLButtonElement>(null);
  const focusTime = useRef<number | null>(null);
  const { groups } = draft;

  function write(next: ScheduleDetailGroup[]) {
    onChange(editScheduleDetail(draft, next));
  }

  function add() {
    const id = groups[groups.length - 1].id + 1;
    focusTime.current = id;
    write([...groups, { id, time: "", tasks: "" }]);
  }

  function remove(id: number) {
    addButton.current?.focus();
    write(groups.length === 1
      ? [{ id, time: "", tasks: "" }]
      : groups.filter(group => group.id !== id));
  }

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="sr-only">{label}</legend>
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_2rem] gap-2 text-xs text-slate-500" aria-hidden="true">
        <span>시간</span>
        <span>할 일</span>
      </div>
      {groups.map((group, index) => (
        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_2rem] items-start gap-2" key={group.id}>
          <input
            ref={node => {
              if (node && focusTime.current === group.id) {
                focusTime.current = null;
                node.focus();
              }
            }}
            aria-label={`${label} ${index + 1}번째 시간`}
            aria-invalid={!isValidTime(group.time.trim())}
            className="input min-w-0 !px-2 font-mono !text-xs"
            value={group.time}
            placeholder="13:50"
            onChange={event => write(groups.map(row => row.id === group.id ? { ...row, time: event.target.value } : row))}
          />
          <textarea
            aria-label={`${label} ${index + 1}번째 할 일`}
            className="input field-sizing-content min-w-0 resize-y !px-2 !text-sm"
            rows={2}
            value={group.tasks}
            placeholder="할 일을 한 줄씩 입력"
            onChange={event => write(groups.map(row => row.id === group.id ? { ...row, tasks: event.target.value } : row))}
          />
          {(groups.length > 1 || group.time || group.tasks) && (
            <button
              type="button"
              aria-label={`${label} ${index + 1}번째 묶음 삭제`}
              className="flex h-11 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-600"
              onClick={() => remove(group.id)}
            >
              <X aria-hidden="true" size={15} />
            </button>
          )}
        </div>
      ))}
      <button ref={addButton} type="button" onClick={add} className="btn-secondary min-h-10 text-xs">
        ＋ 할 일 추가
      </button>
    </fieldset>
  );
}
