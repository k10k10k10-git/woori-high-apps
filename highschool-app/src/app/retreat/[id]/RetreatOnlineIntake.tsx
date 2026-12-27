"use client";

import { useEffect, useMemo, useState } from "react";
import { applicationResponsesPath, retreatFormsPath } from "@/features/retreatApplication/forms";
import { linkRetreatIntake, saveRetreatIntakeIdentity } from "@/lib/db/retreatIntake";
import { db } from "@/lib/firebase";
import { matchRetreatIntake, normalizeRetreatIntakeIdentity, readRetreatIntakeRows, type RetreatIntakeIdentity, type RetreatIntakeRow } from "@/lib/retreatIntake";
import { onValue, ref } from "@/lib/rtdb";
import type { Participant, Student } from "@/lib/types";

const timeFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul",
});
const identityFields = [
  { key: "name", label: "이름", placeholder: "", max: 40 },
  { key: "phone", label: "학생 본인 전화번호", placeholder: "010-0000-0000 또는 없음", max: 20 },
  { key: "part", label: "부서", placeholder: "1 또는 2", max: 1 },
  { key: "grade", label: "학년", placeholder: "1~3", max: 1 },
  { key: "classNo", label: "반", placeholder: "반 번호", max: 2 },
] as const;

export default function RetreatOnlineIntake({ retreatId, students, participants, rosterLoading, onFormsChange }: {
  retreatId: string;
  students: Record<string, Student>;
  participants: Record<string, Participant>;
  rosterLoading: boolean;
  onFormsChange: (hasForms: boolean | null) => void;
}) {
  const [rows, setRows] = useState<RetreatIntakeRow[] | "failed" | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    let failed = false;
    let forms: unknown;
    let responses: unknown;
    function publish() {
      if (active && !failed && forms !== undefined && responses !== undefined) setRows(readRetreatIntakeRows(forms, responses));
    }
    function fail() {
      if (!active) return;
      failed = true;
      setRows("failed");
      onFormsChange(null);
    }
    const unsubscribeForms = onValue(ref(db, retreatFormsPath(retreatId)), snapshot => {
      if (!active) return;
      forms = snapshot.val() ?? null;
      if (!failed) onFormsChange(!!forms && Object.keys(forms).length > 0);
      publish();
    }, fail);
    const unsubscribeResponses = onValue(ref(db, applicationResponsesPath(retreatId)), snapshot => {
      if (!active) return;
      responses = snapshot.val() ?? null;
      publish();
    }, fail);
    return () => {
      active = false;
      unsubscribeForms();
      unsubscribeResponses();
    };
  }, [retreatId, onFormsChange, retry]);

  return (
    <section className="card mb-4 space-y-3 p-4 sm:p-5" aria-labelledby="retreat-online-intake-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h2 id="retreat-online-intake-heading" className="text-base font-bold text-slate-800">온라인 신청 접수</h2>
        {Array.isArray(rows) && <span className="text-sm text-slate-500">{rows.length}건</span>}
      </div>
      {rows === null && <p role="status" className="text-sm text-slate-500">신청 응답을 불러오는 중입니다.</p>}
      {rows === "failed" && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">신청 응답을 불러오지 못했습니다.</p>
          <button type="button" className="btn-secondary" onClick={() => { setRows(null); setRetry(value => value + 1); }}>다시 시도</button>
        </div>
      )}
      {Array.isArray(rows) && (rows.length ? (
        <ul className="divide-y divide-slate-100">
          {rows.map(row => <IntakeEntry key={row.formId + "/" + row.responseId} retreatId={retreatId} row={row}
            students={students} rosterLoading={rosterLoading}
            linked={!row.linkPending && !!row.participantId && !!row.studentId && participants[row.participantId]?.studentId === row.studentId} />)}
        </ul>
      ) : <p className="text-sm text-slate-500">이 수련회의 공유 신청서에 접수된 응답이 없습니다.</p>)}
    </section>
  );
}

function IntakeEntry({ retreatId, row, students, rosterLoading, linked }: {
  retreatId: string;
  row: RetreatIntakeRow;
  students: Record<string, Student>;
  rosterLoading: boolean;
  linked: boolean;
}) {
  const [editor, setEditor] = useState<{ base: RetreatIntakeRow; draft: RetreatIntakeIdentity } | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState<"saved" | "linked" | null>(null);
  const { student, candidates } = useMemo(() => matchRetreatIntake(row.identity, students), [row.identity, students]);
  const pinnedStudent = row.studentId ? students[row.studentId] : undefined;
  const reviewCandidates = row.studentId ? (pinnedStudent ? [pinnedStudent] : []) : candidates;
  const selected = row.studentId ? pinnedStudent : student ?? candidates.find(candidate => candidate.id === selectedId);
  const dirty = !!editor && identityFields.some(({ key }) => editor.draft[key] !== editor.base.identity[key]);
  const staleEdit = !!editor && identityFields.some(({ key }) => row.identity[key] !== editor.base.identity[key]);
  const status = linked ? "연동 완료" : rosterLoading ? "출석부 불러오는 중" : row.studentId ? "연동 대기"
    : student ? "일치" : candidates.length ? "확인 필요" : "대조 후보 없음";

  async function saveIdentity() {
    if (!editor || staleEdit) return;
    const identity = normalizeRetreatIntakeIdentity(editor.draft);
    if (!identity) {
      setError("이름, 학생 본인 전화번호, 부서·학년·반을 확인해 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    setFeedback(null);
    try {
      await saveRetreatIntakeIdentity(retreatId, editor.base, identity);
      setEditor(null);
      setSelectedId("");
      setFeedback("saved");
    } catch (error) {
      setError(error instanceof Error ? error.message : "신청 정보를 저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function link() {
    if (!selected || dirty || staleEdit || rosterLoading) return;
    setBusy(true);
    setError("");
    setFeedback(null);
    try {
      await linkRetreatIntake(retreatId, row, selected);
      setEditor(null);
      setFeedback("linked");
    } catch (error) {
      setError(error instanceof Error ? error.message : "수련회 명단에 반영하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="break-words font-semibold text-slate-800">{row.identity.name}</h3>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${linked || student ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{status}</span>
          </div>
          <p className="mt-1 break-words text-xs text-slate-500">
            {row.formTitle} · {timeFormat.format(row.submittedAt)}
          </p>
          <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
            <div className="flex gap-1.5"><dt className="text-slate-500">학생 전화</dt><dd>{row.identity.phone || "미기입"}</dd></div>
            <div className="flex gap-1.5"><dt className="text-slate-500">신청 반</dt><dd>
              {row.identity.part && row.identity.grade && row.identity.classNo
                ? `${row.identity.part}부 ${row.identity.grade}학년 ${row.identity.classNo}반` : "미기입"}
            </dd></div>
          </dl>
        </div>
        <div className="flex flex-wrap gap-2">
          {!linked && selected && !editor && (
            <button type="button" className="btn-primary text-xs" disabled={busy || rosterLoading} onClick={() => void link()}>
              {row.studentId ? "연동 다시 시도" : "명단에 연동"}
            </button>
          )}
          {linked && pinnedStudent && feedback === "saved" && !editor && (
            <button type="button" className="btn-primary text-xs" disabled={busy || rosterLoading} onClick={() => void link()}>수련회 명단에 반영</button>
          )}
          {!editor && <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => {
            setEditor({ base: row, draft: row.identity }); setSelectedId(""); setFeedback(null); setError("");
          }}>{student || linked ? "신청 정보 수정" : "대조 및 수정"}</button>}
        </div>
      </div>
      {editor && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:p-4">
          <fieldset disabled={busy}>
            <legend className="mb-2 text-sm font-semibold text-slate-800">신청 정보 수정</legend>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {identityFields.map(({ key, label, placeholder, max }) => {
                const affiliation = key !== "name" && key !== "phone";
                return (
                  <label key={key} className={`space-y-1 text-sm font-medium text-slate-700 ${affiliation ? "sm:col-span-2" : "col-span-3"}`}>
                    <span>{label}</span>
                    <input className="input w-full" value={editor.draft[key]} placeholder={placeholder}
                      maxLength={max} inputMode={affiliation ? "numeric" : undefined}
                      onChange={event => setEditor({ ...editor, draft: { ...editor.draft, [key]: event.target.value } })} />
                  </label>
                );
              })}
            </div>
          </fieldset>
          <fieldset disabled={busy || dirty || staleEdit || rosterLoading} className="space-y-2">
            <legend className="mb-2 text-sm font-semibold text-slate-800">출석부 대조</legend>
            {staleEdit ? <p role="status" className="text-sm text-slate-600">신청 정보가 갱신되었습니다. 편집을 닫고 다시 열어 주세요.</p> : dirty ? (
              <p className="text-sm text-slate-600">수정을 저장하면 다시 대조합니다.</p>
            ) : rosterLoading ? (
              <p className="text-sm text-slate-600">출석부를 불러오는 중입니다.</p>
            ) : (
              reviewCandidates.length ? (
                <div className="space-y-2">
                  {reviewCandidates.map(candidate => (
                    <label key={candidate.id} className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
                      <input type="radio" name={row.formId + "/" + row.responseId} className="mt-1"
                        checked={selected?.id === candidate.id} disabled={!!student || !!pinnedStudent}
                        onChange={() => setSelectedId(candidate.id)} />
                      <span>
                        <span className="font-semibold">{candidate.name}</span>
                        <span className="ml-2 text-slate-600">{candidate.buNum ? `${candidate.buNum}부 ` : ""}{candidate.grade}학년 {candidate.class}반</span>
                        <span className="mt-0.5 block text-slate-600">학생 전화 {candidate.phone || "미기입"}</span>
                      </span>
                    </label>
                  ))}
                </div>
              ) : <p className="text-sm text-slate-600">일치하는 출석부 학생을 찾지 못했습니다.</p>
            )}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            {dirty && <button type="button" className="btn-primary text-xs" disabled={busy || staleEdit} onClick={() => void saveIdentity()}>수정 저장</button>}
            {!dirty && selected && <button type="button" className="btn-primary text-xs" disabled={busy || staleEdit || rosterLoading} onClick={() => void link()}>
              {linked ? "수련회 명단에 반영" : "선택한 학생과 연동"}
            </button>}
            <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => {
              setEditor(null); setSelectedId(""); setError("");
            }}>{dirty ? "취소" : "닫기"}</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {feedback && <p role="status" className="text-sm text-emerald-800">
        {feedback === "linked" ? "수련회 명단에 반영했습니다." : linked
          ? "신청 정보를 수정했습니다. 수련회 명단에도 반영할 수 있습니다." : "신청 정보를 수정했습니다."}
      </p>}
    </li>
  );
}
