"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase";
import { onValue, ref } from "@/lib/rtdb";
import { receiptCode, type RetreatApplicationRecord } from "@/features/retreatApplication/application";
import { formResponsesPath, isApplicationId } from "@/features/retreatApplication/forms";

const headers = ["접수 번호", "제출 시각", "이름", "성별", "소속", "학생 연락처", "보호자 연락처", "여행자보험", "기타 사항", "정보 수집 동의"];
const timeFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" });
type SavedResponse = Omit<RetreatApplicationRecord, "id">;

export default function RetreatApplicationResponses({ retreatId, formId, title }: {
  retreatId: string;
  formId: string;
  title: string;
}) {
  const [answers, setAnswers] = useState<RetreatApplicationRecord[] | "failed" | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = onValue(ref(db, formResponsesPath(retreatId, formId)), snapshot => {
      if (!active) return;
      const rows = Object.entries((snapshot.val() ?? {}) as Record<string, SavedResponse>)
        .filter(([id, value]) => isApplicationId(id) && typeof value?.name === "string"
          && Number.isFinite(new Date(value.submittedAt).getTime()))
        .map(([id, value]) => ({ ...value, id }))
        .sort((a, b) => b.submittedAt - a.submittedAt || a.id.localeCompare(b.id));
      setAnswers(rows);
    }, () => { if (active) setAnswers("failed"); });
    return () => { active = false; unsubscribe(); };
  }, [retreatId, formId, retry]);

  return (
    <section className="card space-y-3 p-4" aria-label={`${title} 응답`}>
      <h3 className="font-semibold">{title} 응답{Array.isArray(answers) && ` · ${answers.length}건`}</h3>
      {answers === null && <p role="status">응답을 불러오는 중입니다.</p>}
      {answers === "failed" && <>
        <p role="alert">응답을 불러오지 못했습니다.</p>
        <button type="button" className="btn-secondary"
          onClick={() => { setAnswers(null); setRetry(value => value + 1); }}>다시 시도</button>
      </>}
      {answers?.length === 0 && <p className="text-sm text-slate-500">아직 제출된 응답이 없습니다.</p>}
      {Array.isArray(answers) && answers.length > 0 && <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <caption className="sr-only">{title} 신청 응답</caption>
          <thead><tr>{headers.map(label => <th key={label} scope="col" className="whitespace-nowrap border-b px-3 py-2">{label}</th>)}</tr></thead>
          <tbody>
            {answers.map(answer => {
              const cells = [receiptCode(answer.id), timeFormat.format(answer.submittedAt), answer.name, answer.gender,
                `${answer.part}부 ${answer.grade}학년 ${answer.classNo}반`, answer.studentPhone, answer.guardianPhone,
                answer.insurance === "yes" ? "신청" : "미신청", answer.notes || "—", answer.consent ? "동의" : "미동의"];
              return <tr key={answer.id}>
                {cells.map((value, column) => <td key={headers[column]} className="whitespace-pre-wrap border-b px-3 py-2">{value}</td>)}
              </tr>;
            })}
          </tbody>
        </table>
      </div>}
    </section>
  );
}
