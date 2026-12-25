"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { onValue, ref, set, update } from "@/lib/rtdb";
import {
  formFields, formLink, isApplicationId, readFormDetails, retreatFormPath, retreatFormsPath,
} from "@/features/retreatApplication/forms";

type SavedForm = { id: string; title: string; open: boolean; sheetId?: string; createdAt?: number };
type FormList = Record<string, Omit<SavedForm, "id">>;

export default function RetreatApplicationBuilder({ retreatId, retreatName }: {
  retreatId: string;
  retreatName: string;
}) {
  const [forms, setForms] = useState<SavedForm[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const pendingId = useRef<string | null>(null);
  const running = useRef(false);

  useEffect(() => onValue(ref(db, retreatFormsPath(retreatId)), (snapshot) => {
    const rows = Object.entries((snapshot.val() ?? {}) as FormList)
      .filter(([id, value]) => isApplicationId(id) && typeof value?.title === "string")
      .map(([id, value]) => ({ ...value, id }))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    setForms(rows);
    setStatus("ready");
  }, () => setStatus("failed")), [retreatId, retry]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || status !== "ready") return;
    const element = event.currentTarget;
    const details = readFormDetails(Object.fromEntries(new FormData(element)));
    if (!details) {
      setError("신청서의 모든 항목을 제한 길이 안에서 작성해 주세요.");
      return;
    }
    const id = pendingId.current ??= crypto.randomUUID();
    running.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      // 재시도는 같은 ID를 사용하고 기존 시트 연결 정보를 보존한다.
      await update(ref(db, retreatFormPath(retreatId, id)), { ...details, createdAt: Date.now(), open: true });
      pendingId.current = null;
      element.reset();
      setMessage("신청서를 만들었습니다. 응답 시트가 연결되면 온라인 접수가 열립니다.");
    } catch {
      setError("신청서를 만들지 못했습니다. 입력 내용을 그대로 두고 다시 시도해 주세요.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function close(formId: string) {
    setError("");
    try {
      await set(ref(db, `${retreatFormPath(retreatId, formId)}/open`), false);
      setMessage("접수를 마감했습니다.");
    } catch {
      setError("접수를 마감하지 못했습니다. 다시 시도해 주세요.");
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <h2 className="page-title">수련회 신청서</h2>
      <p className="text-sm text-slate-500">생성한 링크를 참가자에게 공유하세요. 응답은 신청서별 비공개 Google Sheets 파일로 정리됩니다.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {status === "failed" && <button type="button" className="btn-secondary"
        onClick={() => { setStatus("loading"); setRetry(value => value + 1); }}>신청서 목록 다시 불러오기</button>}
      {forms.length > 0 && <section className="card space-y-3 p-4" aria-label="생성한 신청서">
        <ul className="space-y-3">
          {forms.map(form => <li key={form.id} className="flex flex-wrap items-center gap-2">
            <strong className="mr-auto">{form.title}</strong>
            <Link className="btn-secondary" href={formLink(retreatId, form.id)} prefetch={false} target="_blank" rel="noreferrer">신청서 열기</Link>
            {form.sheetId && /^[a-zA-Z0-9_-]{10,100}$/.test(form.sheetId)
              ? <a className="btn-secondary" href={`https://docs.google.com/spreadsheets/d/${form.sheetId}/edit`} target="_blank" rel="noreferrer">응답 시트</a>
              : <span className="text-sm text-slate-500">응답 시트 준비 중</span>}
            {form.open && <button type="button" className="btn-secondary" onClick={() => void close(form.id)}>접수 마감</button>}
          </li>)}
        </ul>
      </section>}
      <form onSubmit={create} className="card space-y-4 p-4 sm:p-6" aria-label="신청서 만들기">
        <fieldset disabled={busy || status !== "ready"} className="space-y-4">
          {formFields.map(({ key, label, max }) => <label key={key} className="block space-y-2">
            <span className="text-sm font-semibold">{label}</span>
            {key === "scripture" || key === "paymentSchedule"
              ? <textarea className="block w-full" name={key} rows={3} required maxLength={max} />
              : <input className="block w-full" name={key} required maxLength={max}
                  defaultValue={key === "title" ? retreatName : undefined} />}
          </label>)}
          <button type="submit" className="btn-primary">{busy ? "생성 중…" : "생성"}</button>
        </fieldset>
      </form>
    </main>
  );
}
