"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useAuth } from "@/context/AuthContext";
import { useUI } from "@/context/UIContext";
import { auth } from "@/lib/firebase";
import { loadXlsx } from "@/lib/exportUtils";
import { decryptInsuranceNumber, readInsurancePrivateKey, type InsuranceRow } from "@/features/retreatApplication/insuranceCrypto";

const endpoint = "/api/retreat-applications/insurance-export";
class InsuranceExportError extends Error {}

export default function RetreatInsuranceExport({ retreatId, formId, count }: {
  retreatId: string; formId: string; count: number;
}) {
  const { user } = useAuth();
  const { uiConfirm } = useUI();
  const [approvedSession, setApprovedSession] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const session = user ? `${user.uid}/${retreatId}/${formId}` : undefined;
  const allowed = session !== undefined && session === approvedSession;

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await user.getIdToken();
        const params = new URLSearchParams({ retreatId, formId });
        const response = await fetch(`${endpoint}?${params}`, {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal, cache: "no-store",
        });
        if (response.ok) {
          const result = await response.json();
          if (!controller.signal.aborted && auth.currentUser?.uid === user.uid) setApprovedSession(result.allowed === true ? session : undefined);
        }
      } catch { /* 자료 요청 버튼은 권한을 확인한 경우에만 표시한다. */ }
    })();
    return () => controller.abort();
  }, [user, retreatId, formId, session]);

  async function exportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !user || running.current || !allowed) return;
    running.current = true;
    setBusy(true);
    setMessage("");
    const assertSameAccount = () => {
      if (auth.currentUser?.uid !== user.uid) throw new InsuranceExportError("로그인 계정이 바뀌었습니다. 다시 로그인해 주세요.");
    };
    try {
      const confirmed = await uiConfirm("보험사에 일괄 제출할 파일에 주민등록번호가 포함됩니다. 지금 내려받을까요?");
      if (!confirmed) return;
      assertSameAccount();
      if (file.size > 8192) throw new InsuranceExportError("교회에서 보관하는 개인키 파일을 확인해 주세요.");
      const key = await readInsurancePrivateKey(await file.text()).catch(() => {
        throw new InsuranceExportError("교회에서 보관하는 PKCS#8 개인키 파일을 확인해 주세요.");
      });
      const token = await user.getIdToken();
      assertSameAccount();
      const response = await fetch(endpoint, {
        method: "POST", cache: "no-store",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ retreatId, formId }),
      });
      const result = await response.json() as { rows?: InsuranceRow[]; error?: string };
      if (!response.ok) throw new InsuranceExportError(result.error ?? "보험 자료를 불러오지 못했습니다.");
      assertSameAccount();
      if (!result.rows?.length) throw new InsuranceExportError("동의한 암호화 보험 응답이 없습니다.");
      const xlsx = await loadXlsx();
      const cells = [["이름", "주민등록번호"]];
      let failedCount = 0;
      for (const row of result.rows) {
        try {
          cells.push([row.name, await decryptInsuranceNumber(key, row.encrypted.ciphertext, { retreatId, formId, id: row.id })]);
        } catch {
          failedCount += 1;
        }
      }
      assertSameAccount();
      if (cells.length === 1) {
        throw new InsuranceExportError("보험 번호를 복호화하지 못했습니다. 이 신청서에 사용한 교회 개인키를 확인해 주세요.");
      }
      if (failedCount && !await uiConfirm(`보험 번호 ${failedCount}건을 확인할 수 없습니다. 정상 ${cells.length - 1}건만 제출 파일에 담을까요?`)) return;
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(cells), "여행자보험");
      assertSameAccount();
      xlsx.writeFile(workbook, `여행자보험-제출-${formId.slice(0, 8)}.xlsx`);
      if (failedCount) setMessage(`번호를 확인하지 못한 ${failedCount}건은 제출 파일에서 빠졌습니다.`);
    } catch (error) {
      setMessage(error instanceof InsuranceExportError
        ? error.message : "보험 제출 파일을 만들지 못했습니다. 교회 개인키와 연결 상태를 확인해 주세요.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return <div className="space-y-2">
    <p className="text-sm">암호화된 보험 번호 {count}건</p>
    {allowed && <>
      <input ref={input} type="file" accept=".pem" hidden onChange={event => void exportFile(event)} />
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "보험사 제출 파일 준비 중…" : "개인키 선택 후 보험사 제출 파일 받기"}
      </button>
    </>}
    {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
  </div>;
}
