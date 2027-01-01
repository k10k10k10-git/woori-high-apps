"use client";

import {
  type FocusEvent,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  IguardMovement,
  IguardPost,
  IguardScheduleBlock,
  IguardSegment,
  IguardStaff,
} from "@/features/iguard/lib/types";
import { syncIguardScheduleOwner, updateIguardScheduleBlock } from "@/features/iguard/lib/db";
import {
  normalizeEnd,
  normalizeTime,
  scheduleTimeError,
  timeRangeLabel,
} from "@/features/iguard/lib/cueSheet";
import { buildScheduleAssignmentSummary } from "@/features/iguard/lib/scheduleSheet";
import { readScheduleDetail, scheduleDetailError, type ScheduleDetailDraft } from "@/features/iguard/lib/scheduleDetail";
import { useUI } from "@/context/UIContext";
import ScheduleDetailEditor from "./ScheduleDetailEditor";
import ScheduleSegmentEditor from "./ScheduleSegmentEditor";

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

interface SheetDraft {
  day: number;
  start: string;
  end: string;
  label: string;
  detail: ScheduleDetailDraft;
  owner: string;
  notice: string;
  note: string;
  meal: boolean;
  noMovement: boolean;
}

function draftOf(block: IguardScheduleBlock): SheetDraft {
  return {
    day: block.day,
    start: block.start,
    end: block.end || "",
    label: block.label,
    detail: readScheduleDetail(block.detail ?? ""),
    owner: block.owner || "",
    notice: block.notice || "",
    note: block.note || "",
    meal: !!block.meal,
    noMovement: !!block.noMovement,
  };
}

function sameDraft(a: SheetDraft, b: SheetDraft): boolean {
  return (Object.keys(a) as (keyof SheetDraft)[]).every(key => key === "detail" ? a.detail.text === b.detail.text : a[key] === b[key]);
}

function SheetFieldLabel({ children }: { children: string }) {
  return <div className="mb-1 text-[length:var(--role-meta)] font-semibold text-slate-600">{children}</div>;
}

type AutoGrowTextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value"> & {
  value: string;
};

function AutoGrowTextarea({
  value,
  className = "",
  ...props
}: AutoGrowTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const resizeToContent = () => {
      textarea.style.height = "auto";
      const borderHeight = textarea.offsetHeight - textarea.clientHeight;
      textarea.style.height = `${textarea.scrollHeight + borderHeight}px`;
    };

    resizeToContent();
    window.addEventListener("resize", resizeToContent);
    return () => window.removeEventListener("resize", resizeToContent);
  }, [value]);

  return (
    <textarea
      {...props}
      ref={textareaRef}
      rows={1}
      value={value}
      className={`input min-h-16 w-full resize-none overflow-hidden px-3 py-2 !text-sm !leading-[1.55] ${className}`}
    />
  );
}

function SaveBadge({ state }: { state: SaveState }) {
  const label = state === "dirty" ? "변경됨"
    : state === "saving" ? "저장 중"
      : state === "saved" ? "저장됨"
        : state === "error" ? "저장 오류"
          : "";
  if (!label) return null;
  return (
    <span
      role={state === "error" ? "alert" : "status"}
      className={`text-[length:var(--role-meta)] font-medium ${
        state === "error" ? "text-red-500"
          : state === "saved" ? "text-emerald-600"
            : "text-emerald-600"
      }`}
    >
      {label}
    </span>
  );
}

function ScheduleSheetRow({
  retreatId,
  block,
  schedule,
  segments,
  movements,
  staff,
  posts,
  onDelete,
}: {
  retreatId: string;
  block: IguardScheduleBlock;
  schedule: IguardScheduleBlock[];
  segments: IguardSegment[];
  movements: IguardMovement[];
  staff: IguardStaff[];
  posts: IguardPost[];
  onDelete: () => void;
}) {
  const { toast } = useUI();
  const rowRef = useRef<HTMLElement | null>(null);
  const editingRef = useRef(false);
  const [draft, setDraft] = useState<SheetDraft>(() => draftOf(block));
  const committedRef = useRef(draft);
  const draftRef = useRef(draft);
  const saveRunRef = useRef(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);

  useEffect(() => {
    if (editingRef.current || !sameDraft(draftRef.current, committedRef.current)) return;
    const next = draftOf(block);
    committedRef.current = next;
    draftRef.current = next;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setDraft(next);
    });
    return () => { cancelled = true; };
  }, [block]);

  const assignmentLines = useMemo(
    () => buildScheduleAssignmentSummary(block.id, segments, movements, staff, posts),
    [block.id, segments, movements, staff, posts],
  );
  const movementCount = movements.filter(movement => movement.blockId === block.id).length;
  const segmentIds = new Set(segments.filter(segment => segment.blockId === block.id).map(segment => segment.id));
  const olderAssignments = assignmentLines.filter(line => !segmentIds.has(line.segmentId));

  function change<K extends keyof SheetDraft>(key: K, value: SheetDraft[K]) {
    const next = { ...draftRef.current, [key]: value };
    draftRef.current = next;
    setDraft(next);
    setSaveState(sameDraft(next, committedRef.current) ? "idle" : "dirty");
  }

  async function save({ forceOwnerSync = false }: { forceOwnerSync?: boolean } = {}): Promise<boolean> {
    const snapshot = draftRef.current;
    const draftChanged = !sameDraft(snapshot, committedRef.current);
    if (!draftChanged && !forceOwnerSync) {
      setSaveState("idle");
      return true;
    }
    const start = normalizeTime(snapshot.start);
    const end = normalizeEnd(snapshot.end);
    const timeError = scheduleTimeError(start, end || undefined) || scheduleDetailError(snapshot.detail);
    if (timeError) {
      setSaveState("error");
      toast(timeError, "warning");
      return false;
    }
    if (!snapshot.label.trim()) {
      setSaveState("error");
      toast("구분을 입력해주세요.", "warning");
      return false;
    }

    const normalized: SheetDraft = {
      ...snapshot,
      start,
      end,
      label: snapshot.label.trim(),
      owner: snapshot.owner.trim(),
      notice: snapshot.notice.trim(),
      note: snapshot.note.trim(),
    };
    // 블록 저장 직후 실시간 구독이 committedRef를 먼저 갱신할 수 있으므로,
    // 담당 변경 여부는 await 전에 고정해야 구조화 동선 동기화를 놓치지 않는다.
    const committed = committedRef.current;
    const ownerChanged = normalized.owner !== committed.owner.trim();
    const run = ++saveRunRef.current;
    setSaveState("saving");
    try {
      if (draftChanged) {
        await updateIguardScheduleBlock(retreatId, block.id, {
          ...(snapshot.day !== committed.day ? { day: normalized.day } : {}),
          ...(snapshot.start !== committed.start ? { start: normalized.start } : {}),
          ...(snapshot.end !== committed.end ? { end: normalized.end || null } : {}),
          ...(snapshot.label !== committed.label ? { label: normalized.label } : {}),
          ...(snapshot.detail.text !== committed.detail.text ? { detail: normalized.detail.text || null } : {}),
          ...(ownerChanged ? { owner: normalized.owner || null } : {}),
          ...(snapshot.notice !== committed.notice ? { notice: normalized.notice || null } : {}),
          ...(snapshot.note !== committed.note ? { note: normalized.note || null } : {}),
          ...(snapshot.meal !== committed.meal ? { meal: normalized.meal || null } : {}),
          ...(snapshot.noMovement !== committed.noMovement ? { noMovement: normalized.noMovement || null } : {}),
        });
      }
      if (ownerChanged || forceOwnerSync) {
        const sync = await syncIguardScheduleOwner(
          retreatId,
          { ...block, ...normalized, end: normalized.end || undefined, detail: normalized.detail.text },
          schedule,
          staff,
          posts,
          segments,
          movements,
        );
        if (sync.unmatched.length > 0) {
          toast(`명단에서 찾지 못한 담당자: ${sync.unmatched.join(", ")}`, "warning");
        }
      }
      if (run !== saveRunRef.current) return false;
      committedRef.current = normalized;
      if (draftRef.current === snapshot) {
        draftRef.current = normalized;
        setDraft(normalized);
        setSaveState("saved");
      } else {
        setSaveState(sameDraft(draftRef.current, normalized) ? "saved" : "dirty");
      }
      return true;
    } catch (error) {
      if (run !== saveRunRef.current) return false;
      setSaveState("error");
      toast(`저장 오류: ${error instanceof Error ? error.message : String(error)}`, "error");
      return false;
    }
  }

  async function toggleCard() {
    if (!open) {
      setVisited(true);
      setOpen(true);
    } else if (await save()) {
      setOpen(false);
    }
  }

  function handleBlur(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    const leavingRow = !(next instanceof Node && rowRef.current?.contains(next));
    const forceOwnerSync = (event.target as HTMLElement).dataset.scheduleOwner === "true";
    if (!leavingRow && !forceOwnerSync) return;
    if (leavingRow) editingRef.current = false;
    void save({ forceOwnerSync });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      void save();
    }
  }

  return (
    <article
      ref={rowRef}
      onFocusCapture={() => { editingRef.current = true; }}
      onBlurCapture={handleBlur}
      onKeyDownCapture={handleKeyDown}
      className="card min-w-0 border-slate-200"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-1 sm:px-4">
        <button type="button" onClick={() => { void toggleCard(); }} aria-expanded={open}
          className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 py-2 text-left">
          <span className="font-mono text-sm text-slate-600">{timeRangeLabel(draft.start, draft.end)}</span>
          <strong className="wrap-anywhere text-sm text-slate-900">{draft.label}</strong>
          <span className="text-xs text-slate-500">{draft.noMovement ? "동선 없음" : `동선 ${movementCount}개`}</span>
          <span className="caret" data-open={open} aria-hidden="true" />
        </button>
        <SaveBadge state={saveState} />
      </div>
      {visited && (
        <div hidden={!open}>
          <div className="grid min-w-0 gap-4 border-t border-slate-200 p-3 sm:p-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div className="grid min-w-0 gap-3 sm:grid-cols-[6rem_11rem_minmax(0,1fr)] xl:col-span-2">
              <div>
                <SheetFieldLabel>일차</SheetFieldLabel>
                <select aria-label={`${block.label} 일차`} className="input min-h-11" value={draft.day} onChange={event => change("day", Number(event.target.value))}>
                  {[...new Set([1, 2, 3, draft.day])].map(day => <option key={day} value={day}>{day}일차</option>)}
                </select>
              </div>
              <div>
                <SheetFieldLabel>시간</SheetFieldLabel>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
                  <input aria-label={`${block.label} 시작 시간`} className="input min-h-11 min-w-0 !px-2 font-mono text-sm"
                    value={draft.start} onChange={event => change("start", event.target.value)} />
                  <span className="text-xs text-slate-500">~</span>
                  <input aria-label={`${block.label} 종료 시간`} className="input min-h-11 min-w-0 !px-2 font-mono text-sm"
                    value={draft.end} onChange={event => change("end", event.target.value)} placeholder="종료" />
                </div>
              </div>
              <div>
                <SheetFieldLabel>일정 이름</SheetFieldLabel>
                <input aria-label={`${block.label} 일정 이름`} className="input min-h-11 w-full text-sm font-semibold"
                  value={draft.label} onChange={event => change("label", event.target.value)} />
                <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-600">
                  <label className="flex min-h-11 items-center gap-1.5">
                    <input type="checkbox" checked={draft.meal} onChange={event => change("meal", event.target.checked)} />
                    식사
                  </label>
                  <label className="flex min-h-11 items-center gap-1.5">
                    <input type="checkbox" checked={draft.noMovement} onChange={event => change("noMovement", event.target.checked)} />
                    동선 없음
                  </label>
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <SheetFieldLabel>내용</SheetFieldLabel>
              <ScheduleDetailEditor label={`${block.label} 내용`} draft={draft.detail} onChange={value => change("detail", value)} />
            </div>

            <div className="min-w-0">
              <SheetFieldLabel>담당·동선</SheetFieldLabel>
              <ScheduleSegmentEditor retreatId={retreatId} block={block} allSegments={segments} movements={movements} staff={staff} posts={posts} />
              {olderAssignments.length > 0 && (
                <div className="mt-2 space-y-1">
                  {olderAssignments.map(line => (
                    <div key={`${line.segmentId}-${line.postId}`} className="whitespace-pre-wrap break-words text-[length:var(--role-meta)] leading-relaxed text-slate-500">
                      <span className="font-semibold text-emerald-600">{line.segmentLabel}</span>
                      {" · "}{line.postLabel}: {line.assignees.join(", ")}
                    </div>
                  ))}
                </div>
              )}
              {(block.owner || draft.owner) && (
                <details className="mt-2 text-sm text-slate-600">
                  <summary className="min-h-11 cursor-pointer py-2">기존 담당 메모</summary>
                  <AutoGrowTextarea aria-label={`${block.label} 담당`} data-schedule-owner="true"
                    value={draft.owner} onChange={event => change("owner", event.target.value)} />
                </details>
              )}
            </div>

            <div className="min-w-0 xl:col-span-2">
              <SheetFieldLabel>특이사항</SheetFieldLabel>
              <AutoGrowTextarea aria-label={`${block.label} 특이사항`} value={draft.notice}
                onChange={event => change("notice", event.target.value)} placeholder="주의사항·준비물·예외" />
            </div>

            <div className="flex flex-wrap items-start justify-between gap-2 xl:col-span-2">
              <details className="min-w-0 flex-1 text-sm text-slate-600">
                <summary className="min-h-11 cursor-pointer py-2">제작 메모</summary>
                <AutoGrowTextarea aria-label={`${block.label} 제작 메모`} value={draft.note} onChange={event => change("note", event.target.value)} />
              </details>
              <button type="button" onClick={onDelete} className="min-h-11 rounded-md px-2 text-xs text-slate-600 hover:bg-red-50 hover:text-red-600">
                일정 삭제
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

export default function ScheduleSheetEditor({
  retreatId,
  schedule,
  segments,
  movements,
  staff,
  posts,
  selectedDay,
  onSelectDay,
  onDelete,
}: {
  retreatId: string;
  schedule: IguardScheduleBlock[];
  segments: IguardSegment[];
  movements: IguardMovement[];
  staff: IguardStaff[];
  posts: IguardPost[];
  selectedDay: number | "all";
  onSelectDay: (day: number | "all") => void;
  onDelete: (block: IguardScheduleBlock) => void;
}) {
  const days = [...new Set([1, 2, 3, ...schedule.map(block => block.day)])].sort((a, b) => a - b);
  const visibleDays = selectedDay === "all" ? days.filter(day => schedule.some(block => block.day === day)) : [selectedDay];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="segment segment-fit" role="group" aria-label="큐싯 일자 필터">
          <button
            type="button"
            onClick={() => onSelectDay("all")}
            aria-pressed={selectedDay === "all"}
          >
            전체 {schedule.length}
          </button>
          {days.map(day => (
            <button
              key={day}
              type="button"
              onClick={() => onSelectDay(day)}
              aria-pressed={selectedDay === day}
            >
              {day}일차 {schedule.filter(block => block.day === day).length}
            </button>
          ))}
        </div>
        {schedule.length > 0 && <p className="text-xs text-slate-500">일정 카드를 벗어나면 자동 저장 · ⌘/Ctrl + Enter 즉시 저장</p>}
      </div>

      {!schedule.some(block => visibleDays.includes(block.day)) && (
        <div className="card empty-note"><p>등록된 일정이 없어요. 위의 ‘일정 추가’에서 시작하세요.</p></div>
      )}
      {schedule.length > 0 && (
        <div className="space-y-4">
          {days.filter(day => schedule.some(block => block.day === day)).map(day => (
            <section key={day} hidden={!visibleDays.includes(day)} className="min-w-0 space-y-2">
              <h3 className="text-sm font-semibold text-slate-800">{day}일차</h3>
              {schedule.filter(block => block.day === day).map(block => (
                <ScheduleSheetRow
                  key={block.id}
                  retreatId={retreatId}
                  block={block}
                  schedule={schedule}
                  segments={segments}
                  movements={movements}
                  staff={staff}
                  posts={posts}
                  onDelete={() => onDelete(block)}
                />
              ))}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
