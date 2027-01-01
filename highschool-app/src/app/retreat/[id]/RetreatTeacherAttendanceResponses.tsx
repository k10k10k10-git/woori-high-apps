"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { formatApplicationDates } from "@/features/retreatApplication/dates";
import type { TeacherAttendanceResponse } from "@/features/retreatApplication/teacherAttendance";
import { subscribeToTeacherAttendanceResponses } from "@/lib/db/private";
import RetreatInsuranceExport from "./RetreatInsuranceExport";

const timeFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" });
const attendanceLabels = { 전참: "전체 참석", 부분참: "부분 참석", 불참: "불참" };

const consentLabel = "여행자보험 개인정보 동의";

/** 펼쳤을 때 보이는 전체 내용. 비어 있는 항목은 뺀다. */
function responseDetails(row: TeacherAttendanceResponse) {
  return [
    ["제출 시각", timeFormat.format(row.submittedAt)],
    ["성함", row.name],
    ["소속", row.bu],
    ["참석 여부", attendanceLabels[row.status]],
    ["부분 참석 일정", row.partialSchedule ?? formatApplicationDates(row.partialDate ?? "", "with-weekday")],
    ["출발 시간", row.departureTime],
    ["이동 수단", row.travel],
    ["출발지", row.departurePlace],
    ["카풀 운영 가능 여부", row.carpoolAvailable === undefined ? "" : row.carpoolAvailable ? "가능" : "불가능"],
    ["탑승 가능 인원", row.carpoolSeats ? `${row.carpoolSeats}명` : ""],
    ["자녀 참석", row.childrenCount ? row.childrenCount + "명" : ""],
    [consentLabel, row.insuranceConsent === undefined ? "" : row.insuranceConsent ? "동의" : "미동의"],
  ].filter((item): item is [string, string] => !!item[1]);
}

/** 접은 줄에 이어 쓰는 나머지 내용. 넘치면 말줄임되고 [더보기]에서 모두 보인다. */
function responseSummary(row: TeacherAttendanceResponse) {
  return responseDetails(row).slice(row.bu ? 4 : 3).map(([label, value]) =>
    label === "자녀 참석" ? `자녀 ${value}` : label === consentLabel ? `보험 ${value}` : value).join(" · ");
}

export default function RetreatTeacherAttendanceResponses({ retreatId, formId }: { retreatId: string; formId: string }) {
  const [answers, setAnswers] = useState<TeacherAttendanceResponse[] | "failed" | null>(null);
  const [retry, setRetry] = useState(0);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());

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
  const rows = Array.isArray(answers) ? answers : [];
  const includeDepartment = rows.some(row => !!row.bu);
  const sealedCount = rows.filter(row => row.insuranceSealed).length;
  const headCell = "whitespace-nowrap border-b border-[var(--color-border)] px-3 py-2";
  const cell = "whitespace-nowrap px-3 py-1";

  function toggle(id: string) {
    setOpenIds(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function renderTable(renderNumber?: (id: string) => ReactNode) {
    return <div className="max-h-[min(60dvh,28rem)] overflow-auto overscroll-contain" tabIndex={0} role="region" aria-label="교사 참석 응답 표">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 z-10 bg-[var(--color-surface-strong)]"><tr>
          <th scope="col" className={`${headCell} hidden sm:table-cell`}>제출 시각</th>
          <th scope="col" className={headCell}>성함</th>
          {includeDepartment && <th scope="col" className={headCell}>소속</th>}
          <th scope="col" className={headCell}>참석 여부</th>
          <th scope="col" className={`${headCell} hidden sm:table-cell`}>추가 내용</th>
          <th scope="col" className={headCell}><span className="sr-only">전체 내용</span></th>
        </tr></thead>
        <tbody>{rows.map(row => {
          const open = openIds.has(row.id);
          const detailId = `${sectionId}-${row.id}`;
          return <Fragment key={row.id}>
            <tr className="border-t border-[var(--color-border)]">
              <td className={`${cell} hidden sm:table-cell`}>{timeFormat.format(row.submittedAt)}</td>
              <td className={`${cell} max-w-28 truncate sm:max-w-40`}>{row.name}</td>
              {includeDepartment && <td className={cell}>{row.bu || "—"}</td>}
              <td className={cell}>{attendanceLabels[row.status]}</td>
              <td className={`${cell} hidden w-full max-w-0 truncate sm:table-cell`}>{responseSummary(row) || "—"}</td>
              <td className={`${cell} text-right`}>
                <button type="button" className="btn-secondary" aria-expanded={open} aria-controls={open ? detailId : undefined}
                  aria-label={`${row.name} 응답 ${open ? "접기" : "더보기"}`} onClick={() => toggle(row.id)}>
                  {open ? "접기" : "더보기"}
                </button>
              </td>
            </tr>
            {open && <tr id={detailId} className="bg-[var(--color-surface-hover)]">
              <td colSpan={includeDepartment ? 6 : 5} className="px-3 py-3">
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{responseDetails(row).map(([label, value]) => <div key={label}>
                  <dt className="text-xs text-[var(--color-text-muted)]">{label}</dt>
                  <dd className="whitespace-pre-wrap break-words">
                    {value}
                    {label === consentLabel && row.insuranceSealed && renderNumber?.(row.id)}
                  </dd>
                </div>)}</dl>
              </td>
            </tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </div>;
  }
  return <section className="card space-y-3 p-4" id={sectionId} aria-labelledby={`${sectionId}-title`}>
    <h3 className="font-semibold" id={`${sectionId}-title`}>교사 참석 응답</h3>
    {answers === null && <p role="status">교사 응답을 불러오는 중입니다.</p>}
    {answers === "failed" && <>
      <p role="alert">교사 응답을 불러오지 못했습니다.</p>
      <button type="button" className="btn-secondary" onClick={() => { setAnswers(null); setRetry(value => value + 1); }}>다시 시도</button>
    </>}
    {Array.isArray(answers) && !rows.length && <p>아직 제출된 교사 응답이 없습니다.</p>}
    {rows.length > 0 && (sealedCount > 0
      ? <RetreatInsuranceExport retreatId={retreatId} formId={formId} kind="teacher" count={sealedCount}>{renderTable}</RetreatInsuranceExport>
      : renderTable())}
  </section>;
}
