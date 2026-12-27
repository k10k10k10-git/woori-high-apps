"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { useUI } from "@/context/UIContext";
import { canViewRetreatInsuranceNumbers } from "@/features/portal/accessPolicy";
import { residentNumberPattern, type InsuranceRow } from "@/features/retreatApplication/insuranceCrypto";
import { auth } from "@/lib/firebase";
import { loadXlsx } from "@/lib/exportUtils";
import type { User } from "@/lib/supabaseAuth";

const endpoint = "/api/retreat-applications/insurance-export";
type RenderInsuranceNumber = (id: string) => ReactNode;
type InsuranceContent = (renderNumber?: RenderInsuranceNumber) => ReactNode;
type NumberView = { id: string; state: "loading" | "failed" } | { id: string; state: "visible"; number: string };
type InsuranceForm = { retreatId: string; formId: string; children?: InsuranceContent };

export default function RetreatInsuranceExport({ retreatId, formId, count, children, showExport = true }:
  InsuranceForm & { count: number; showExport?: boolean }) {
  const { user, loading, roleError, roles } = useAuth();
  return <>
    <p className="text-sm">암호화된 보험 번호 {count}건</p>
    {user && !loading && !roleError && canViewRetreatInsuranceNumbers(roles)
      ? <InsuranceControls key={user.uid + "/" + retreatId + "/" + formId + "/" + showExport}
          user={user} retreatId={retreatId} formId={formId} showExport={showExport}>
          {children}
        </InsuranceControls>
      : children?.()}
  </>;
}

function InsuranceControls({ user, retreatId, formId, children, showExport }: InsuranceForm & { user: User; showExport: boolean }) {
  const { uiConfirm } = useUI();
  const [allowed, setAllowed] = useState(false);
  const [numberView, setNumberView] = useState<NumberView>();
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const lookup = useRef<AbortController | null>(null);
  const transfer = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await user.getIdToken();
        const params = new URLSearchParams({ retreatId, formId });
        const response = await fetch(endpoint + "?" + params, {
          headers: { Authorization: "Bearer " + token }, signal: controller.signal, cache: "no-store",
        });
        const result = response.ok ? await response.json() : null;
        if (!controller.signal.aborted && auth.currentUser?.uid === user.uid) setAllowed(result?.allowed === true);
      } catch { /* 서버에서 권한을 확인한 경우에만 버튼을 표시한다. */ }
    })();
    return () => {
      controller.abort();
      lookup.current?.abort();
      transfer.current?.abort();
    };
  }, [user, retreatId, formId]);

  function sameAccount(signal: AbortSignal) {
    return !signal.aborted && auth.currentUser?.uid === user.uid;
  }

  function hideNumber() {
    lookup.current?.abort();
    setNumberView(undefined);
  }

  async function requestInsurance<T>(signal: AbortSignal, id?: string): Promise<T | undefined> {
    if (id === undefined && !showExport) return;
    const token = await user.getIdToken();
    if (!sameAccount(signal)) return;
    const response = await fetch(endpoint, {
      method: "POST", cache: "no-store", signal,
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ retreatId, formId, id }),
    });
    if (!sameAccount(signal)) return;
    if (response.status === 401 || response.status === 403) {
      setAllowed(false);
      hideNumber();
      transfer.current?.abort();
      setMessage("보험 자료 열람 권한을 확인해 주세요.");
      return;
    }
    if (!response.ok) throw new Error("보험 자료를 확인하지 못했습니다.");
    const result = await response.json() as T;
    return sameAccount(signal) ? result : undefined;
  }

  async function revealNumber(id: string) {
    if (!allowed) return;
    lookup.current?.abort();
    const controller = new AbortController();
    lookup.current = controller;
    setNumberView({ id, state: "loading" });
    try {
      const result = await requestInsurance<{ number?: unknown }>(controller.signal, id);
      if (result === undefined) return;
      if (typeof result?.number !== "string" || !residentNumberPattern.test(result.number)) throw new Error();
      setNumberView({ id, state: "visible", number: result.number });
    } catch {
      if (sameAccount(controller.signal)) setNumberView({ id, state: "failed" });
    }
  }

  async function exportFile() {
    if (!showExport || !allowed || transfer.current) return;
    const controller = new AbortController();
    transfer.current = controller;
    setExporting(true);
    setMessage("");
    try {
      if (!await uiConfirm("보험사에 일괄 제출할 파일에 주민등록번호가 포함됩니다. 지금 내려받을까요?")) return;
      const result = await requestInsurance<{ rows?: InsuranceRow[] }>(controller.signal);
      if (result === undefined) return;
      if (!Array.isArray(result?.rows) || !result.rows.length || result.rows.some(row =>
        typeof row?.name !== "string" || typeof row.number !== "string" || !residentNumberPattern.test(row.number),
      )) throw new Error();
      const xlsx = await loadXlsx();
      if (!sameAccount(controller.signal)) return;
      const cells = [["이름", "주민등록번호"], ...result.rows.map(row => [row.name, row.number])];
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(cells), "여행자보험");
      xlsx.writeFile(workbook, "여행자보험-제출-" + formId.slice(0, 8) + ".xlsx");
    } catch {
      if (sameAccount(controller.signal)) setMessage("보험 제출 파일을 만들지 못했습니다.");
    } finally {
      transfer.current = null;
      if (sameAccount(controller.signal)) setExporting(false);
    }
  }

  function renderNumber(id: string) {
    const view = numberView?.id === id ? numberView : undefined;
    return <div className="mt-1 flex flex-wrap items-center gap-2">
      {view?.state === "visible" && <span className="whitespace-nowrap font-mono">{view.number}</span>}
      {view?.state === "visible" || view?.state === "loading"
        ? <button type="button" className="btn-secondary" onClick={hideNumber}>
            {view.state === "loading" ? "번호 조회 취소" : "번호 숨기기"}
          </button>
        : <button type="button" className="btn-secondary" onClick={() => void revealNumber(id)}>번호 보기</button>}
      {view?.state === "failed" && <span role="alert">번호를 확인하지 못했습니다.</span>}
    </div>;
  }

  const verified = allowed && auth.currentUser?.uid === user.uid;
  return <>
    {verified && showExport && <button type="button" className="btn-secondary" disabled={exporting} onClick={() => void exportFile()}>
      {exporting ? "보험사 제출 파일 준비 중…" : "보험사 제출 파일 받기"}
    </button>}
    {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
    {children?.(verified ? renderNumber : undefined)}
  </>;
}
