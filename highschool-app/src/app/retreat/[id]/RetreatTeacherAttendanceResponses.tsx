"use client";

import { useEffect, useState } from "react";
import { formatApplicationDates } from "@/features/retreatApplication/dates";
import type { TeacherAttendanceResponse } from "@/features/retreatApplication/teacherAttendance";
import { subscribeToTeacherAttendanceResponses } from "@/lib/db/private";

const timeFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" });
const attendanceLabels = { 전참: "전체 참석", 부분참: "부분 참석", 불참: "불참" };

function responseCells(row: TeacherAttendanceResponse, includeDepartment: boolean) {
  return [
    timeFormat.format(row.submittedAt), row.name, ...(includeDepartment ? [row.bu] : []), attendanceLabels[row.status],
    row.partialSchedule ?? formatApplicationDates(row.partialDate ?? "", "with-weekday"),
    row.departureTime, row.travel, row.departurePlace, row.childrenCount ? row.childrenCount + "명" : "",
    row.insuranceConsent === undefined ? "" : row.insuranceConsent ? "동의" : "미동의",
  ];
}

export default function RetreatTeacherAttendanceResponses({ retreatId, formId }: { retreatId: string; formId: string }) {
  const [answers, setAnswers] = useState<TeacherAttendanceResponse[] | "failed" | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToTeacherAttendanceResponses(retreatId, formId, rows => {
      if (active) setAnswers(rows);
    }, () => {
      if (active) setAnswers("failed");
    });
    return () => { active = false; unsubscribe(); };
  }, [retreatId, formId, retry]);

  const sectionId = `teacher-attendance-responses-${formId}`;
  const includeDepartment = Array.isArray(answers) && answers.some(row => !!row.bu);
  const labels = [
    "제출 시각", "성함", ...(includeDepartment ? ["소속"] : []), "참석 여부", "부분 참석 일정", "출발 시간",
    "이동 수단", "자차 출발지", "자녀 참석", "여행자보험 개인정보 동의",
  ];
  return <section className="card space-y-3 p-4" id={sectionId} aria-labelledby={`${sectionId}-title`}>
    <h3 className="font-semibold" id={`${sectionId}-title`}>교사 참석 응답</h3>
    {answers === null && <p role="status">교사 응답을 불러오는 중입니다.</p>}
    {answers === "failed" && <>
      <p role="alert">교사 응답을 불러오지 못했습니다.</p>
      <button type="button" className="btn-secondary" onClick={() => { setAnswers(null); setRetry(value => value + 1); }}>다시 시도</button>
    </>}
    {Array.isArray(answers) && (answers.length > 0 ? <div className="overflow-auto" tabIndex={0} role="region" aria-label="교사 참석 응답 표">
      <table className="min-w-full text-left text-sm">
        <thead><tr>{labels.map(label => <th key={label} scope="col" className="whitespace-nowrap border-b border-[var(--color-border)] px-3 py-2">{label}</th>)}</tr></thead>
        <tbody>{answers.map(row => <tr key={row.id} className="even:bg-[var(--color-surface-hover)]">
          {responseCells(row, includeDepartment).map((value, index) =>
            <td key={labels[index]} className="min-w-24 whitespace-pre-wrap break-words px-3 py-2">{value || "—"}</td>)}
        </tr>)}</tbody>
      </table>
    </div> : <p>아직 제출된 교사 응답이 없습니다.</p>)}
  </section>;
}
