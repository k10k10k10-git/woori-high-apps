"use client";

import { useEffect, useRef, useState } from "react";
import type { IguardMovement, IguardPost, IguardScheduleBlock, IguardSegment, IguardStaff } from "@/features/iguard/lib/types";
import {
  deleteIguardMovementById,
  deleteIguardSegment,
  ensureIguardDefaultSegment,
  replaceIguardSegmentMovement,
  saveIguardSegment,
  setIguardSegmentMovement,
  updateIguardMovementById,
  updateIguardSegment,
} from "@/features/iguard/lib/db";
import { isDefaultSegment } from "@/features/iguard/lib/defaultSegment";
import { useUI } from "@/context/UIContext";

type Assignee = `staff:${string}` | "tbd" | "actor";

function postLabel(post: IguardPost) {
  return post.area ? `[${post.area}] ${post.name}` : post.name;
}

function MovementEditor({ retreatId, blockId, segmentId, movement, movements, staff, posts, onClose }: {
  retreatId: string;
  blockId: string;
  segmentId?: string;
  movement?: IguardMovement;
  movements: IguardMovement[];
  staff: IguardStaff[];
  posts: IguardPost[];
  onClose: () => void;
}) {
  const { toast, uiConfirm } = useUI();
  const [draft, setDraft] = useState({
    postId: movement?.postId || "",
    assignee: (movement?.staffId ? `staff:${movement.staffId}` : movement?.actor ? "actor" : "tbd") as Assignee,
    actor: movement?.actor || "",
    round: (movement?.round || "") as NonNullable<IguardMovement["round"]> | "",
    detail: movement?.detail || "",
    note: movement?.note || "",
  });
  const [saving, setSaving] = useState(false);
  const postMissing = !!draft.postId && !posts.some(post => post.id === draft.postId);
  const staffMissing = draft.assignee.startsWith("staff:") && !staff.some(person => `staff:${person.id}` === draft.assignee);
  const postInput = useRef<HTMLSelectElement>(null);
  useEffect(() => { postInput.current?.focus(); }, []);

  function change<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft(previous => ({ ...previous, [key]: value }));
  }

  async function save() {
    if (saving || !draft.postId || (postMissing && draft.postId !== movement?.postId)) return;
    if (draft.assignee === "actor" && !draft.actor.trim()) {
      toast("비스탭 담당 이름을 입력해주세요.", "warning");
      return;
    }
    const staffId = draft.assignee.startsWith("staff:") ? draft.assignee.slice(6) : null;
    const actor = draft.assignee === "actor" ? draft.actor.trim() : null;
    const sameSlot = movement && draft.postId === movement.postId && staffId === (movement.staffId || null) && actor === (movement.actor || null);
    setSaving(true);
    try {
      const targetSegment = segmentId ?? await ensureIguardDefaultSegment(retreatId, blockId);
      if (staffId && movements.some(row => row.id !== movement?.id && row.segmentId === targetSegment
        && row.postId === draft.postId && row.staffId === staffId)) {
        toast("이 포스트에 이미 배정된 담당자예요.", "warning");
        return;
      }
      const slot = staffId ? undefined : sameSlot ? movement.slot || 1 : movements
        .filter(row => row.segmentId === targetSegment && row.postId === draft.postId)
        .reduce((max, row) => Math.max(max, row.slot || 0), 0) + 1;
      const data = {
        blockId,
        segmentId: targetSegment,
        postId: draft.postId,
        staffId,
        slot,
        actor,
        round: draft.round || (movement ? null : undefined),
        detail: draft.detail.trim() || null,
        note: draft.note.trim() || (movement ? null : undefined),
        source: "manual" as const,
      };
      if (!movement) await setIguardSegmentMovement(retreatId, data);
      else if (sameSlot) await updateIguardMovementById(retreatId, movement.id, data);
      else await replaceIguardSegmentMovement(retreatId, movement.id, data);
      onClose();
    } catch (error) {
      toast(`저장 오류: ${error instanceof Error ? error.message : String(error)}`, "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!movement || saving || !await uiConfirm("이 동선 배정을 삭제할까요?")) return;
    setSaving(true);
    try {
      await deleteIguardMovementById(retreatId, movement.id);
      onClose();
    } catch (error) {
      toast(`삭제 오류: ${error instanceof Error ? error.message : String(error)}`, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form aria-label={movement ? "동선 수정" : "동선 추가"} className="rounded-lg border border-slate-200 bg-white p-2"
      onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={saving} className="grid min-w-0 gap-2">
        <div className="grid min-w-0 gap-2 sm:grid-cols-3">
          <label className="grid min-w-0 gap-1 text-xs text-slate-600">포스트
            <select ref={postInput} className="input min-w-0 text-sm" required value={draft.postId} onChange={event => change("postId", event.target.value)}>
              <option value="">포스트 선택</option>
              {postMissing && <option value={draft.postId}>삭제된 포스트</option>}
              {posts.map(post => <option key={post.id} value={post.id}>{postLabel(post)}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-slate-600">담당
            <select className="input min-w-0 text-sm" value={draft.assignee} onChange={event => change("assignee", event.target.value as Assignee)}>
              <option value="tbd">담당 미정</option><option value="actor">비스탭 담당</option>
              {staffMissing && <option value={draft.assignee}>명단 없음</option>}
              {staff.map(person => <option key={person.id} value={`staff:${person.id}`}>{person.name}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-slate-600">식사 구분
            <select className="input min-w-0 text-sm" value={draft.round} onChange={event => change("round", event.target.value as typeof draft.round)}>
              <option value="">없음</option><option value="선밥">선밥</option><option value="후밥">후밥</option>
            </select>
          </label>
        </div>
        {draft.assignee === "actor" && <input aria-label="비스탭 담당 이름" className="input text-sm" required value={draft.actor} onChange={event => change("actor", event.target.value)} />}
        <details className="text-sm text-slate-600">
          <summary className="min-h-10 cursor-pointer py-2">상세 위치·메모</summary>
          <div className="grid gap-2 sm:grid-cols-2">
            <input aria-label="상세 위치" className="input text-sm" value={draft.detail} onChange={event => change("detail", event.target.value)} placeholder="상세 위치" />
            <input aria-label="동선 메모" className="input text-sm" value={draft.note} onChange={event => change("note", event.target.value)} placeholder="메모" />
          </div>
        </details>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {movement && <button type="button" onClick={remove} className="min-h-11 px-2 text-sm text-red-600">삭제</button>}
          <button type="button" onClick={onClose} className="btn-secondary min-h-11 text-xs">취소</button>
          <button type="submit" className="btn-primary min-h-11 text-xs">{saving ? "저장 중" : "동선 저장"}</button>
        </div>
      </fieldset>
    </form>
  );
}
function SegmentSection({ retreatId, blockId, segment, segmentCount, movements, staff, posts }: {
  retreatId: string;
  blockId: string;
  segment?: IguardSegment;
  segmentCount: number;
  movements: IguardMovement[];
  staff: IguardStaff[];
  posts: IguardPost[];
}) {
  const { toast, uiConfirm } = useUI();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const rows = segment ? movements.filter(row => row.segmentId === segment.id) : [];
  const defaultSection = !segment || isDefaultSegment(segment);

  async function saveSettings(form: HTMLFormElement) {
    if (!segment) return;
    const data = new FormData(form);
    const label = String(data.get("label")).trim();
    if (!label) return toast("구간 이름을 입력해주세요.", "warning");
    try {
      await updateIguardSegment(retreatId, segment.id, {
        label,
        order: Number(data.get("order")),
        zone: (data.get("zone") || null) as IguardSegment["zone"],
        note: String(data.get("note")).trim() || null,
      });
      setSettings(false);
    } catch (error) { toast(`저장 오류: ${error instanceof Error ? error.message : String(error)}`, "error"); }
  }

  async function removeSegment() {
    if (!segment || segmentCount <= 1) return;
    if (!await uiConfirm(`"${segment.label}" 구간과 그 동선을 모두 삭제할까요?`)) return;
    try { await deleteIguardSegment(retreatId, segment.id); }
    catch (error) { toast(`삭제 오류: ${error instanceof Error ? error.message : String(error)}`, "error"); }
  }

  return (
    <section aria-label={defaultSection ? "공통 담당" : segment.label} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h4 className="min-w-0 wrap-anywhere text-sm font-semibold text-slate-800">{defaultSection ? "공통 담당" : segment.label}</h4>
        {segment && <button type="button" aria-expanded={settings} onClick={() => setSettings(value => !value)} className="min-h-11 px-2 text-xs text-slate-600">구간 편집</button>}
      </div>
      {settings && segment && (
        <form className="mb-2 grid gap-2" aria-label="구간 편집" onSubmit={event => { event.preventDefault(); void saveSettings(event.currentTarget); }}>
          <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_6rem]">
            <input name="label" aria-label="구간 이름" className="input min-w-0 text-sm" required defaultValue={segment.label} />
            <input name="order" aria-label="구간 순서" className="input min-w-0 text-sm" type="number" required min={0} defaultValue={segment.order} />
            <select name="zone" aria-label="구역" className="input min-w-0 text-sm" defaultValue={segment.zone || ""}>
              <option value="">구역 없음</option><option value="위">위</option><option value="아래">아래</option>
            </select>
          </div>
          <input name="note" aria-label="구간 메모" className="input text-sm" defaultValue={segment.note || ""} placeholder="구간 메모" />
          <div className="flex flex-wrap justify-end gap-2">
            {segmentCount > 1 && <button type="button" onClick={removeSegment} className="min-h-11 px-2 text-sm text-red-600">구간 삭제</button>}
            <button type="submit" className="btn-secondary min-h-11 text-xs">구간 저장</button>
          </div>
        </form>
      )}
      <div className="space-y-1">
        {rows.map(row => {
          const post = posts.find(item => item.id === row.postId);
          const name = row.staffId ? staff.find(person => person.id === row.staffId)?.name || "명단 없음" : row.actor || "담당 미정";
          return (
            <div key={row.id} className="min-w-0">
              <button type="button" aria-expanded={editingId === row.id}
                className="grid min-h-11 w-full min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-md bg-white px-2 py-1 text-left text-sm hover:bg-slate-100"
                onClick={event => {
                  editButton.current = event.currentTarget;
                  setEditingId(editingId === row.id ? null : row.id);
                }}>
                <span className="wrap-anywhere">{post ? postLabel(post) : "삭제된 포스트"}</span>
                <span className="wrap-anywhere font-medium">{name}</span>
                <span className="text-xs text-slate-500">{row.round || "-"}</span>
              </button>
              {editingId === row.id && <MovementEditor retreatId={retreatId} blockId={blockId} segmentId={segment?.id} movement={row}
                movements={movements} staff={staff} posts={posts} onClose={() => {
                  setEditingId(null);
                  requestAnimationFrame(() => editButton.current?.focus());
                }} />}
            </div>
          );
        })}
      </div>
      {posts.length > 0 && (
        adding ? <MovementEditor retreatId={retreatId} blockId={blockId} segmentId={segment?.id} movements={movements}
          staff={staff} posts={posts} onClose={() => {
            setAdding(false);
            requestAnimationFrame(() => addButton.current?.focus());
          }} />
          : <button ref={addButton} type="button" onClick={() => setAdding(true)} className="btn-secondary mt-2 min-h-11 text-xs">
            {defaultSection ? "＋ 담당 추가" : "＋ 동선"}
          </button>
      )}
    </section>
  );
}

export default function ScheduleSegmentEditor({ retreatId, block, allSegments, movements, staff, posts }: {
  retreatId: string;
  block: IguardScheduleBlock;
  allSegments: IguardSegment[];
  movements: IguardMovement[];
  staff: IguardStaff[];
  posts: IguardPost[];
}) {
  const { toast } = useUI();
  const [newLabel, setNewLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const blockSegments = allSegments.filter(segment => segment.blockId === block.id)
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "ko"));
  const defaultSegment = blockSegments.find(isDefaultSegment);
  const extraSegments = blockSegments.filter(segment => segment !== defaultSegment);

  async function addSegment() {
    const label = newLabel.trim();
    if (!label || saving) return;
    setSaving(true);
    try {
      await saveIguardSegment(retreatId, {
        blockId: block.id,
        order: blockSegments.reduce((max, segment) => Math.max(max, segment.order), 0) + 1,
        label,
        source: "manual",
      });
      setNewLabel("");
      setAdding(false);
    } catch (error) { toast(`저장 오류: ${error instanceof Error ? error.message : String(error)}`, "error"); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-2">
      <SegmentSection key="common" retreatId={retreatId} blockId={block.id} segment={defaultSegment}
        segmentCount={blockSegments.length} movements={movements} staff={staff} posts={posts} />
      {extraSegments.map(segment => (
        <SegmentSection key={segment.id} retreatId={retreatId} blockId={block.id} segment={segment}
          segmentCount={blockSegments.length} movements={movements} staff={staff} posts={posts} />
      ))}
      {adding ? (
        <form aria-label="이동 구간 추가" className="flex flex-wrap items-center gap-2"
          onSubmit={event => { event.preventDefault(); void addSegment(); }}>
          <input aria-label="새 구간 이름" className="input min-w-0 flex-1 text-sm" placeholder="예: 강당 → 식당"
            required disabled={saving} value={newLabel} onChange={event => setNewLabel(event.target.value)} />
          <button type="button" disabled={saving} onClick={() => setAdding(false)} className="btn-secondary min-h-11 text-xs">취소</button>
          <button type="submit" disabled={saving} className="btn-primary min-h-11 text-xs">구간 추가</button>
        </form>
      ) : <button type="button" onClick={() => setAdding(true)} className="btn-secondary min-h-11 text-xs">＋ 이동 구간 추가</button>}
      {posts.length === 0 && <p className="text-xs text-slate-600">담당을 지정하려면 포스트 편집에서 장소를 먼저 등록하세요.</p>}
    </div>
  );
}
