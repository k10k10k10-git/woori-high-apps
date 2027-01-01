"use client";

import { useEffect, useState } from "react";
import { useUI } from "@/context/UIContext";
import { formatApplicationDates } from "@/features/retreatApplication/dates";
import type { ApplicationResponseSheet } from "@/features/retreatApplication/responses";
import { matchTeacherAttendanceResponse, type TeacherAttendanceResponse } from "@/features/retreatApplication/teacherAttendance";
import { loadTeachersFromDB, saveTeacherAttendanceSheet, subscribeToTeacherAttendanceResponses, subscribeToTeacherAttendanceSheet, type LoadableTeacher } from "@/lib/db";
import { useSubmitLock } from "@/lib/useSubmitLock";

type SourceProps = { retreatId: string; year: number; carpool: boolean };

function LinkedResponses({ retreatId, year, carpool, formId }: SourceProps & { formId: string }) {
  const [responses, setResponses] = useState<TeacherAttendanceResponse[] | "error">();
  const [teachers, setTeachers] = useState<LoadableTeacher[] | "error">();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const off = subscribeToTeacherAttendanceResponses(retreatId, formId, rows => {
      if (active) setResponses(rows);
    }, () => {
      if (active) setResponses("error");
    });
    void loadTeachersFromDB(year, retreatId).then(
      roster => { if (active) setTeachers(roster.coTeachersUnavailable ? "error" : roster.teachers); },
      () => { if (active) setTeachers("error"); },
    );
    return () => { active = false; off(); };
  }, [retreatId, year, formId, retry]);

  const rows = Array.isArray(responses)
    ? responses.filter(row => !carpool || (row.status === "부분참" && !!row.travel)) : [];

  return <>
    {responses === "error" && <p role="alert">교사 응답을 불러오지 못했습니다.</p>}
    {teachers === "error" && <p role="alert">우리틴즈 교사 명단을 불러오지 못했습니다.</p>}
    {(responses === "error" || teachers === "error") && <button type="button" className="btn-secondary" onClick={() => {
      setResponses(undefined);
      setTeachers(undefined);
      setRetry(value => value + 1);
    }}>다시 시도</button>}
    {responses === undefined && <p role="status">교사 응답을 불러오는 중입니다.</p>}
    {Array.isArray(responses) && rows.length === 0 && <p className="text-sm text-slate-500">
      {carpool ? "제출된 교사 이동 응답이 없습니다." : "제출된 교사 응답이 없습니다."}
    </p>}
    {rows.length > 0 && <div className="max-h-[min(60dvh,28rem)] overflow-auto overscroll-contain" tabIndex={0}
      role="region" aria-label={carpool ? "연결된 교사 이동 응답" : "연결된 교사 참석 응답"}>
      <table className="min-w-full text-left text-sm">
        <thead className="sticky top-0 z-10 bg-[var(--color-surface-strong)]"><tr>
          {["성함", "우리틴즈 부서·반", "참석", "부분 참석 날짜", "출발 시간", "이동 수단", "출발지"].map(label =>
            <th key={label} scope="col" className="whitespace-nowrap border-b border-[var(--color-border)] px-3 py-2">{label}</th>)}
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className="even:bg-[var(--color-surface-hover)]">
          <th scope="row" className="min-w-20 px-3 py-2">{row.name}</th>
          <td className="min-w-32 px-3 py-2">{Array.isArray(teachers)
            ? matchTeacherAttendanceResponse(row, teachers) : teachers === "error" ? "명단 확인 필요" : "조회 중…"}</td>
          <td className="whitespace-nowrap px-3 py-2">{row.status}</td>
          <td className="min-w-28 px-3 py-2">{(row.partialSchedule ?? formatApplicationDates(row.partialDate ?? "", "with-weekday")) || "—"}</td>
          <td className="min-w-24 whitespace-pre-wrap px-3 py-2">{row.departureTime || "—"}</td>
          <td className="whitespace-nowrap px-3 py-2">{row.travel || "—"}</td>
          <td className="min-w-28 whitespace-pre-wrap break-words px-3 py-2">{row.departurePlace || "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </>;
}

export default function TeacherResponseLink({ retreatId, year, carpool, sheets, sheetListError, onRetrySheets }: SourceProps & {
  sheets?: ApplicationResponseSheet[];
  sheetListError: boolean;
  onRetrySheets: () => void;
}) {
  const { toast } = useUI();
  const { busy, run } = useSubmitLock();
  const [linked, setLinked] = useState<string | null>();
  const [selected, setSelected] = useState<string>();
  const [linkError, setLinkError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const off = subscribeToTeacherAttendanceSheet(retreatId, id => {
      if (active) { setLinked(id); setLinkError(false); }
    }, () => {
      if (active) { setLinked(undefined); setLinkError(true); }
    });
    return () => { active = false; off(); };
  }, [retreatId, retry]);

  const formId = selected ?? linked ?? "";
  const linkedSheet = sheets?.find(sheet => sheet.id === linked);
  const validChoice = !formId || sheets?.some(sheet => sheet.id === formId);

  return <section className="card mb-4 space-y-3 p-4" aria-label={carpool ? "교사 카풀 응답 연동" : "교사 참석 응답 연동"}>
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 grow">
        <label className="mb-1 block text-sm font-semibold" htmlFor="teacher-response-sheet">교사 응답 시트</label>
        <select id="teacher-response-sheet" className="input" value={formId}
          disabled={busy || linked === undefined || !sheets} onChange={event => setSelected(event.target.value)}>
          <option value="">연결 안 함</option>
          {sheets?.map(sheet => <option key={sheet.id} value={sheet.id}>{sheet.title}</option>)}
          {formId && sheets && !validChoice && <option value={formId} disabled>연결된 시트를 찾을 수 없음</option>}
        </select>
      </div>
      <button type="button" className="btn-secondary" disabled={busy || linked === undefined || !sheets || !validChoice || formId === (linked ?? "")}
        onClick={() => void run(async () => {
          try {
            await saveTeacherAttendanceSheet(retreatId, formId || null);
            setSelected(undefined);
            toast(formId ? "교사 응답 시트를 연결했습니다." : "교사 응답 시트 연결을 해제했습니다.", "success");
          } catch (error) {
            toast(error instanceof Error ? error.message : "교사 응답 시트 설정을 저장하지 못했습니다.", "error");
          }
        })}>{busy ? "저장 중…" : "연결 설정 저장"}</button>
    </div>
    {linkError || sheetListError ? <div>
      <p role="alert">교사 응답 시트 설정을 불러오지 못했습니다.</p>
      <button type="button" className="btn-secondary mt-2" onClick={() => {
        if (linkError) { setLinkError(false); setRetry(value => value + 1); }
        if (sheetListError) onRetrySheets();
      }}>다시 시도</button>
    </div> : linked === undefined || !sheets ? <p role="status">교사 응답 시트를 불러오는 중입니다.</p>
      : linked && !linkedSheet ? <p role="alert">연결된 시트가 삭제되었습니다. 다른 시트를 선택해 주세요.</p>
      : null}
    {linkedSheet && <LinkedResponses key={linkedSheet.id} retreatId={retreatId} year={year} formId={linkedSheet.id} carpool={carpool} />}
  </section>;
}
