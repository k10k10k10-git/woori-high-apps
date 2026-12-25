"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { onValue, ref } from "@/lib/rtdb";
import { closeRetreatApplicationForm, saveRetreatApplicationForm } from "@/lib/db";
import RetreatApplicationResponses from "./RetreatApplicationResponses";
import {
  eventFields, formLink, isApplicationId, paymentAccountField, readFormDetails, registrationPeriodFields, retreatFormsPath,
} from "@/features/retreatApplication/forms";

type SavedForm = { id: string; title: string; open: boolean; createdAt?: number };
type FormList = Record<string, Omit<SavedForm, "id">>;

export default function RetreatApplicationBuilder({ retreatId, retreatName }: {
  retreatId: string;
  retreatName: string;
}) {
  const [forms, setForms] = useState<SavedForm[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const selectedForm = forms.find(form => form.id === selectedId);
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
      // 저장 확인을 받지 못했더라도 같은 ID로 재시도한다.
      await saveRetreatApplicationForm(retreatId, id, details);
      pendingId.current = null;
      element.reset();
      setMessage("신청서를 만들었습니다. 링크를 참가자에게 공유할 수 있습니다.");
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
      await closeRetreatApplicationForm(retreatId, formId);
      setMessage("접수를 마감했습니다.");
    } catch {
      setError("접수를 마감하지 못했습니다. 다시 시도해 주세요.");
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <h2 className="page-title">수련회 신청서</h2>
      <p className="text-sm text-slate-500">생성한 링크를 참가자에게 공유하세요. 제출된 응답은 이 화면에서 신청서별로 확인할 수 있습니다.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {status === "failed" && <button type="button" className="btn-secondary"
        onClick={() => { setStatus("loading"); setRetry(value => value + 1); }}>신청서 목록 다시 불러오기</button>}
      {forms.length > 0 && <section className="card space-y-3 p-4" aria-label="생성한 신청서">
        <ul className="space-y-3">
          {forms.map(form => <li key={form.id} className="flex flex-wrap items-center gap-2">
            <strong className="mr-auto">{form.title}</strong>
            <Link className="btn-secondary" href={formLink(retreatId, form.id)} prefetch={false} target="_blank" rel="noreferrer">신청서 열기</Link>
            <button type="button" className="btn-secondary" aria-expanded={selectedId === form.id}
              onClick={() => setSelectedId(id => id === form.id ? undefined : form.id)}>응답 보기</button>
            {form.open && <button type="button" className="btn-secondary" onClick={() => void close(form.id)}>접수 마감</button>}
          </li>)}
        </ul>
      </section>}
      {selectedForm && status === "ready" && <RetreatApplicationResponses key={selectedForm.id}
        retreatId={retreatId} formId={selectedForm.id} title={selectedForm.title} />}
      <form onSubmit={create} className="card space-y-4 p-4 sm:p-6" aria-label="신청서 만들기">
        <fieldset disabled={busy || status !== "ready"} className="space-y-4">
          {eventFields.map(({ key, label, max }) => <label key={key} className="block space-y-2">
            <span className="text-sm font-semibold">{label}</span>
            {key === "scripture"
              ? <textarea className="block w-full" name={key} rows={3} required maxLength={max} />
              : <input className="block w-full" name={key} required maxLength={max}
                  defaultValue={key === "title" ? retreatName : undefined} />}
          </label>)}
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold">신청 및 회비</legend>
            {registrationPeriodFields.map(({ key, label, max }) => <label key={key} className="block space-y-2">
              <span className="text-sm font-semibold">{label}</span>
              <textarea className="block w-full" name={key} rows={2} required maxLength={max} />
            </label>)}
          </fieldset>
          <label className="block space-y-2">
            <span className="text-sm font-semibold">{paymentAccountField.label}</span>
            <input className="block w-full" name={paymentAccountField.key} required maxLength={paymentAccountField.max} />
          </label>
          <button type="submit" className="btn-primary">{busy ? "생성 중…" : "생성"}</button>
        </fieldset>
      </form>
    </main>
  );
}
