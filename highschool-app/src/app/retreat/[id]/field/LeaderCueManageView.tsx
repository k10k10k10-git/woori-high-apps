"use client";
import { useMemo, useState } from "react";
import { Eye, FilePdf, Printer, X } from "@phosphor-icons/react";
import type { IguardScheduleBlock } from "@/features/iguard/lib/types";
import { updateIguardScheduleBlock } from "@/features/iguard/lib/db";
import { compareBlocks, timeRangeLabel } from "@/features/iguard/lib/scheduleTime";
import OverlayShell from "@/components/OverlayShell";
import { useUI } from "@/context/UIContext";
import { buildPrintDocument, escapeHtml, printAsPDF } from "@/lib/exportUtils";

type LeaderCueEntry = { block: IguardScheduleBlock; note: string };

function printBody(retreatName: string, entries: LeaderCueEntry[]): string {
  const days = [...new Set(entries.map(({ block }) => block.day))];
  return `
    <style>
      html, body { color: #17202b; background: #fff; }
      body { font-size: 10.5pt; }
      .leader-cue-title { font-size: 20pt; }
      .leader-cue-retreat { margin: 3px 0 20px; color: #475569; }
      h2 { break-after: avoid; color: #065f46; font-size: 12pt; }
      table { table-layout: fixed; font-size: 10pt; }
      th, td { border-color: #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
      thead { display: table-header-group; }
      td.leader-cue-note { white-space: pre-wrap; line-height: 1.55; }
      @media screen {
        html { background: #edf0f3; }
        body { max-width: 210mm; min-height: 297mm; margin: 0 auto; padding: clamp(12px, 4vw, 10mm); }
      }
      @media print { body { padding: 0; } }
    </style>
    <h1 class="leader-cue-title">조장 큐싯</h1>
    <p class="leader-cue-retreat">${escapeHtml(retreatName)}</p>
    ${days.map(day => `
      <h2>${escapeHtml(day)}일차</h2>
      <table>
        <colgroup><col style="width:18%"><col style="width:23%"><col></colgroup>
        <thead><tr><th scope="col">시간</th><th scope="col">일정</th><th scope="col">조장 안내·행동</th></tr></thead>
        <tbody>${entries.filter(({ block }) => block.day === day).map(({ block, note }) => `
          <tr><td>${escapeHtml(timeRangeLabel(block))}</td><td>${escapeHtml(block.label)}</td><td class="leader-cue-note">${escapeHtml(note)}</td></tr>
        `).join("")}</tbody>
      </table>
    `).join("")}`;
}

function LeaderNoteEditor({ block, text, onChange, onSave }: {
  block: IguardScheduleBlock;
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-slate-500">{timeRangeLabel(block)}</span>
        <span className="text-sm font-semibold text-slate-800">{block.label}</span>
      </div>
      <textarea
        aria-label={`${block.day}일차 ${timeRangeLabel(block)} ${block.label} 조장 안내·행동`}
        value={text}
        placeholder="조장이 이 시간대에 해야 할 안내·행동"
        rows={Math.max(3, Math.min(10, text.split("\n").length + 1))}
        onChange={e => onChange(e.target.value)}
        onBlur={onSave}
        className="w-full min-h-[96px] resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700 outline-none focus:border-emerald-400"
      />
    </div>
  );
}

export default function LeaderCueManageView({ retreatId, retreatName, schedule }: {
  retreatId: string;
  retreatName: string;
  schedule: IguardScheduleBlock[];
}) {
  const { toast } = useUI();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ html: string; pdf: boolean } | null>(null);
  const sorted = useMemo(() => [...schedule].sort(compareBlocks), [schedule]);
  const days = useMemo(() => [...new Set(sorted.map(b => b.day))], [sorted]);
  const textFor = (block: IguardScheduleBlock) => drafts[block.id] ?? block.leaderNote ?? "";
  const entries = sorted.map(block => ({ block, note: textFor(block).trim() })).filter(({ note }) => note);
  const title = `${retreatName} 조장 큐싯`;
  const closePreview = () => setPreview(null);

  async function save(block: IguardScheduleBlock, text: string) {
    const note = text.trim();
    if (note === (block.leaderNote ?? "").trim()) return;
    try {
      await updateIguardScheduleBlock(retreatId, block.id, { leaderNote: note || null });
    } catch (e) {
      toast(`저장 오류: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  }

  function print(html: string) {
    if (!printAsPDF(html, title)) toast("팝업을 허용한 뒤 다시 시도해주세요.", "warning");
  }

  if (schedule.length === 0) {
    return (
      <div className="card p-8 text-center text-slate-400">
        <div className="text-3xl mb-2">🧑‍🏫</div>
        <p>스탭 전체 큐싯을 먼저 입력하면<br />조장 큐싯을 관리할 수 있습니다.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">조장 큐싯</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!entries.length} onClick={() => setPreview({ html: printBody(retreatName, entries), pdf: false })} className="btn-secondary">
            <Eye size={17} aria-hidden="true" /> 인쇄 미리보기
          </button>
          <button type="button" disabled={!entries.length} onClick={() => setPreview({ html: printBody(retreatName, entries), pdf: true })} className="btn-secondary">
            <FilePdf size={17} aria-hidden="true" /> PDF 저장
          </button>
          <button type="button" disabled={!entries.length} onClick={() => print(printBody(retreatName, entries))} className="btn-primary">
            <Printer size={17} aria-hidden="true" /> 인쇄
          </button>
        </div>
        {entries.length === 0 && <p className="w-full text-sm text-slate-500">조장 안내·행동을 입력하면 출력할 수 있습니다.</p>}
      </div>
      {days.map(day => (
        <div key={day} className="mb-4">
          <div className="mb-2 text-sm font-semibold text-slate-700">{day}일차</div>
          <div className="grid gap-2">
            {sorted.filter(block => block.day === day).map(block => (
              <LeaderNoteEditor
                key={block.id}
                block={block}
                text={textFor(block)}
                onChange={text => setDrafts(current => ({ ...current, [block.id]: text }))}
                onSave={() => void save(block, textFor(block))}
              />
            ))}
          </div>
        </div>
      ))}
      {preview && (
        <OverlayShell label="조장 큐싯 인쇄 미리보기" onClose={closePreview} variant="fullscreen-mobile" panelClassName="modal-card w-full max-w-4xl p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="mr-auto text-lg font-bold text-slate-900">인쇄 미리보기</h2>
            {preview.pdf ? (
              <button type="button" onClick={() => print(preview.html)} className="btn-primary">PDF 저장 창 열기</button>
            ) : (
              <>
                <button type="button" onClick={() => setPreview({ ...preview, pdf: true })} className="btn-secondary">PDF 저장</button>
                <button type="button" onClick={() => print(preview.html)} className="btn-primary">인쇄</button>
              </>
            )}
            <button type="button" onClick={closePreview} data-autofocus aria-label="인쇄 미리보기 닫기" className="compact-icon-control">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          {preview.pdf && <p className="mb-3 text-sm text-slate-600">인쇄 창이 열리면 대상을 ‘PDF로 저장’으로 선택하세요.</p>}
          <iframe title="조장 큐싯 출력 문서" srcDoc={buildPrintDocument(preview.html, title)} sandbox="" tabIndex={-1} className="block h-[65dvh] w-full rounded-lg border border-slate-200 bg-white" />
        </OverlayShell>
      )}
    </div>
  );
}
