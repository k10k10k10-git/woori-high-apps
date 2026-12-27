"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { db } from "@/lib/firebase";
import { loadXlsx } from "@/lib/exportUtils";
import { onValue, ref } from "@/lib/rtdb";
import type { RetreatApplicationRecord } from "@/features/retreatApplication/application";
import { formResponsesPath, isApplicationId } from "@/features/retreatApplication/forms";
import { readInsuranceCiphertext, type SavedInsurance } from "@/features/retreatApplication/insuranceCrypto";
import RetreatInsuranceExport from "./RetreatInsuranceExport";

const columns = [
  { label: "제출 시각", width: 21 },
  { label: "이름", width: 14 },
  { label: "성별", width: 9 },
  { label: "소속", width: 21 },
  { label: "학생 연락처", width: 17 },
  { label: "보호자 연락처", width: 17 },
  { label: "여행자보험", width: 22 },
  { label: "기타 사항", width: 42 },
  { label: "정보 수집 동의", width: 16 },
] as const;
const timeFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" });
type SavedResponse = Omit<RetreatApplicationRecord, "id"> & { encryptedInsurance?: SavedInsurance };
type ResponseRow = RetreatApplicationRecord & { insuranceSealed: boolean };

function responseCells(answer: ResponseRow) {
  const group = [
    answer.part && `${answer.part}부`, answer.grade && `${answer.grade}학년`, answer.classNo && `${answer.classNo}반`,
  ].filter(Boolean).join(" ");
  return [
    timeFormat.format(answer.submittedAt), answer.name, answer.gender ?? "", group,
    answer.studentPhone ?? "", answer.guardianPhone ?? "",
    answer.insuranceSealed ? "신청 · 번호 암호화" : answer.insurance === "yes" ? "신청" : "미신청",
    answer.notes ?? "", answer.consent ? "동의" : "미동의",
  ];
}

export default function RetreatApplicationResponses({ retreatId, formId, title }: {
  retreatId: string;
  formId: string;
  title: string;
}) {
  const [answers, setAnswers] = useState<ResponseRow[] | "failed" | null>(null);
  const [retry, setRetry] = useState(0);
  const [downloadState, setDownloadState] = useState<"ready" | "working" | "failed">("ready");
  const download = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = onValue(ref(db, formResponsesPath(retreatId, formId)), snapshot => {
      if (!active) return;
      const rows = Object.entries((snapshot.val() ?? {}) as Record<string, SavedResponse>)
        .filter(([id, value]) => isApplicationId(id) && typeof value?.name === "string"
          && Number.isFinite(new Date(value.submittedAt).getTime()))
        .map(([id, { encryptedInsurance, ...value }]) => ({
          ...value, id, insuranceSealed: value.insurance === "yes" && value.consent === true
            && Number.isFinite(encryptedInsurance?.consentedAt) && !!readInsuranceCiphertext(encryptedInsurance),
        }))
        .sort((a, b) => b.submittedAt - a.submittedAt || a.id.localeCompare(b.id));
      setAnswers(rows);
    }, () => {
      if (!active) return;
      download.current?.abort();
      download.current = null;
      setDownloadState("ready");
      setAnswers("failed");
    });
    return () => {
      active = false;
      download.current?.abort();
      download.current = null;
      unsubscribe();
    };
  }, [retreatId, formId, retry]);

  async function downloadResponses() {
    if (!Array.isArray(answers) || !answers.length || download.current) return;
    const request = new AbortController();
    download.current = request;
    setDownloadState("working");
    let failed = false;
    try {
      const xlsx = await loadXlsx();
      if (request.signal.aborted) return;
      const sheet = xlsx.utils.aoa_to_sheet([columns.map(({ label }) => label), ...answers.map(responseCells)]);
      sheet["!cols"] = columns.map(({ width }) => ({ wch: width }));
      // 연락처의 앞자리와 신청자가 입력한 문구를 문자열로 보존한다.
      for (const [address, cell] of Object.entries(sheet)) {
        if (address.startsWith("!") || typeof cell?.v !== "string") continue;
        cell.t = "s";
        delete cell.f;
      }
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, sheet, "신청 응답");
      const filename = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "수련회";
      xlsx.writeFile(workbook, `${filename}-응답.xlsx`);
    } catch {
      failed = true;
    } finally {
      if (download.current === request) {
        download.current = null;
        setDownloadState(failed ? "failed" : "ready");
      }
    }
  }

  const sealedCount = Array.isArray(answers) ? answers.filter(answer => answer.insuranceSealed).length : 0;
  const sheetTitle = `${title} 응답 시트`;
  function renderResponses(renderNumber?: (id: string) => ReactNode) {
    if (!Array.isArray(answers)) return null;
    return <div role="region" aria-label="시트 데이터" tabIndex={0}
      className="max-h-[28rem] overflow-auto rounded-lg border border-[var(--color-border)]">
      <table className="min-w-full border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">{sheetTitle}</caption>
        <thead className="sticky top-0 z-10 bg-[var(--color-surface-strong)]">
          <tr>{columns.map(({ label }) => <th key={label} scope="col"
            className="whitespace-nowrap border-b border-r border-[var(--color-border)] px-3 py-2 last:border-r-0">{label}</th>)}</tr>
        </thead>
        <tbody>
          {!answers.length && <tr><td colSpan={columns.length} className="px-3 py-5 text-[var(--color-text-secondary)]">
            아직 제출된 응답이 없습니다.
          </td></tr>}
          {answers.map(answer => <tr key={answer.id} className="even:bg-[var(--color-surface-hover)]">
            {responseCells(answer).map((value, column) => <td key={columns[column].label}
              className={`border-b border-r border-[var(--color-border)] px-3 py-2 align-top last:border-r-0 ${columns[column].label === "기타 사항"
                ? "min-w-44 whitespace-pre-wrap break-words" : "whitespace-nowrap"}`}>
              {value || "—"}
              {columns[column].label === "여행자보험" && answer.insuranceSealed && renderNumber?.(answer.id)}
            </td>)}
          </tr>)}
        </tbody>
      </table>
    </div>;
  }

  return (
    <section id={`application-response-sheet-${formId}`} className="card space-y-3 p-4" aria-label={sheetTitle}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="font-semibold">{sheetTitle}</h3>
          {Array.isArray(answers) && <span className="text-sm text-[var(--color-text-secondary)]">{answers.length}건</span>}
        </div>
        {Array.isArray(answers) && answers.length > 0 && <button type="button" className="btn-secondary"
          disabled={downloadState === "working"} onClick={() => void downloadResponses()}>
          {downloadState === "working" ? "엑셀 준비 중…" : "엑셀 다운로드"}
        </button>}
      </div>
      {answers === null && <p role="status">응답을 불러오는 중입니다.</p>}
      {answers === "failed" && <>
        <p role="alert">응답을 불러오지 못했습니다.</p>
        <button type="button" className="btn-secondary"
          onClick={() => { setAnswers(null); setRetry(value => value + 1); }}>다시 시도</button>
      </>}
      {downloadState === "failed" && <p className="text-sm text-red-700" role="alert">엑셀 파일을 만들지 못했습니다. 다시 시도해 주세요.</p>}
      {sealedCount > 0
        ? <RetreatInsuranceExport retreatId={retreatId} formId={formId} count={sealedCount}>{renderResponses}</RetreatInsuranceExport>
        : renderResponses()}
    </section>
  );
}
