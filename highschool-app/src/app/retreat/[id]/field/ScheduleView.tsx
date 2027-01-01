"use client";
import { useRef, useState } from "react";
import { Group, IguardScheduleBlock, IguardStaff, IguardPost, AssignedIguardMovement, IguardBus, IguardMovement, IguardSegment } from "@/features/iguard/lib/types";
import { saveIguardScheduleBlock, deleteIguardScheduleBlock } from "@/features/iguard/lib/db";
import { useUI } from "@/context/UIContext";
import {
  EMPTY,
  normalizeTime,
  normalizeEnd,
  resolveOvernight,
  scheduleTimeError,
  timeRangeLabel,
  looksLikeMeal,
} from "@/features/iguard/lib/cueSheet";
import StaffRosterBar from "./ScheduleStaffRoster";
import CueSheetImportPanel from "./ScheduleCueSheetImport";
import ScheduleSheetEditor from "./ScheduleSheetEditor";

const EMPTY_FORM = { day: EMPTY.day, start: "", end: "", label: "", meal: false };

export default function ScheduleView({ retreatId, schedule, staff, posts, segments, movementRecords, buses, groups, absentStaffNames = [], sheetSettingsOpen = false, onSheetSettingsClose }: {
  retreatId: string;
  retreatName: string;
  schedule: IguardScheduleBlock[];
  staff: IguardStaff[];
  posts: IguardPost[];
  segments: IguardSegment[];
  movements: AssignedIguardMovement[];
  movementRecords: IguardMovement[];
  buses: IguardBus[];
  groups: Group[];
  absentStaffNames?: string[];
  sheetSettingsOpen?: boolean;
  onSheetSettingsClose?: () => void;
}) {
  const { toast, uiConfirm } = useUI();
  const [form, setForm] = useState(EMPTY_FORM);
  const [addingBlock, setAddingBlock] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number | "all">("all");
  const [saving, setSaving] = useState(false);
  const startInput = useRef<HTMLInputElement>(null);

  async function add() {
    if (saving) return;
    const start = normalizeTime(form.start);
    const end = normalizeEnd(form.end);
    if (!start || !form.label.trim()) return toast("시작 시간과 일정 이름을 입력해주세요.", "warning");
    // 자정 넘김 정규화 — 시트 임포트와 동일 규칙(24시+ 표기, 패턴 10b).
    // 현장에서 "23:30~02:00"처럼 사람이 읽는 대로 입력해도 막히지 않게 폼에서도 적용한다(2026-07-12).
    const resolved = resolveOvernight(form.day, start, end || undefined);
    const timeError = scheduleTimeError(resolved.start, resolved.end || undefined);
    if (timeError) return toast(timeError, "warning");
    if (resolved.converted) {
      toast(`자정 넘김 일정으로 정리했습니다: ${form.day}일차 ${timeRangeLabel(start, end || undefined)} → ${resolved.day}일차 ${timeRangeLabel(resolved.start, resolved.end || undefined)}`, "info");
    }
    setSaving(true);
    try {
      await saveIguardScheduleBlock(retreatId, {
        day: resolved.day, start: resolved.start, end: resolved.end || undefined,
        label: form.label.trim(),
        meal: form.meal || looksLikeMeal(form.label, "") || undefined,
        source: "manual",
      });
      setForm({ ...EMPTY_FORM, day: form.day });
      if (selectedDay !== "all") setSelectedDay(resolved.day);
      toast("일정을 추가했습니다.", "success");
    } catch (e) { toast(`저장 오류: ${e instanceof Error ? e.message : String(e)}`, "error"); }
    finally {
      setSaving(false);
      requestAnimationFrame(() => startInput.current?.focus());
    }
  }
  async function del(b: IguardScheduleBlock) {
    if (!await uiConfirm(`"${b.label}" 블록을 삭제할까요?`)) return;
    try { await deleteIguardScheduleBlock(retreatId, b.id); } catch (e) { toast(`삭제 오류: ${e}`, "error"); }
  }
  return (
    <div>
      <StaffRosterBar staff={staff} groups={groups} schedule={schedule} posts={posts} segments={segments} movements={movementRecords} absentStaffNames={absentStaffNames} />
      <CueSheetImportPanel retreatId={retreatId} schedule={schedule} staff={staff} posts={posts} segments={segments} movementRecords={movementRecords} buses={buses} open={sheetSettingsOpen} onClose={onSheetSettingsClose || (() => undefined)} />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">스탭 전체 큐싯</h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setAddingBlock(value => !value);
            if (!addingBlock && selectedDay !== "all") setForm(previous => ({ ...previous, day: selectedDay }));
            if (!addingBlock) requestAnimationFrame(() => startInput.current?.focus());
          }}
          disabled={saving}
          aria-expanded={addingBlock}
          className="btn-primary min-h-11 whitespace-nowrap"
        >
          {addingBlock ? "추가 닫기" : "＋ 일정 추가"}
        </button>
      </div>

      {addingBlock && (
        <form className="card mb-4 border-emerald-100 p-3" aria-label="일정 추가" onSubmit={event => { event.preventDefault(); void add(); }}>
          <fieldset disabled={saving} className="grid grid-cols-2 items-end gap-2.5 md:grid-cols-[6rem_7rem_7rem_minmax(0,1fr)_auto]">
            <label className="grid gap-1 text-xs text-slate-600">일차
              <select className="input w-full" value={form.day} onChange={e => setForm(p => ({ ...p, day: Number(e.target.value) }))}>
                {[1, 2, 3].map(d => <option key={d} value={d}>{d}일차</option>)}
              </select></label>
            <label className="grid gap-1 text-xs text-slate-600">시작
              <input ref={startInput} className="input w-full" placeholder="08:30" required value={form.start} onChange={e => setForm(p => ({ ...p, start: e.target.value }))} /></label>
            <label className="grid gap-1 text-xs text-slate-600">종료
              <input className="input w-full" placeholder="09:00 또는 ~" value={form.end} onChange={e => setForm(p => ({ ...p, end: e.target.value }))} /></label>
            <label className="col-span-2 grid gap-1 text-xs text-slate-600 md:col-span-1">일정 이름
              <input className="input w-full" placeholder="예: 등록" required value={form.label} onChange={e => setForm(p => ({ ...p, label: e.target.value }))} /></label>
            <div className="col-span-2 flex flex-wrap items-end justify-end gap-2 md:col-span-1">
              <label className="flex h-[44px] items-center gap-1 text-sm text-slate-600">
                <input type="checkbox" checked={form.meal} onChange={e => setForm(p => ({ ...p, meal: e.target.checked }))} /> 식사
              </label>
              <button type="submit" className="btn-primary min-h-11 whitespace-nowrap">{saving ? "추가 중" : "일정 추가"}</button>
            </div>
          </fieldset>
        </form>
      )}

        <ScheduleSheetEditor
          retreatId={retreatId}
          schedule={schedule}
          segments={segments}
          movements={movementRecords}
          staff={staff}
          posts={posts}
          selectedDay={selectedDay}
          onSelectDay={day => {
            setSelectedDay(day);
            if (day !== "all") setForm(previous => ({ ...previous, day }));
          }}
          onDelete={del}
        />
    </div>
  );
}
