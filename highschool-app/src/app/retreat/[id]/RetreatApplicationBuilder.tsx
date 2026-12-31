"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { auth, db } from "@/lib/firebase";
import { onValue, ref } from "@/lib/rtdb";
import { changeRetreatApplicationForm, saveRetreatApplicationForm } from "@/lib/db";
import { useUI } from "@/context/UIContext";
import RetreatApplicationDatePicker from "./RetreatApplicationDatePicker";
import RetreatApplicationResponses from "./RetreatApplicationResponses";
import RetreatTeacherAttendanceResponses from "./RetreatTeacherAttendanceResponses";
import {
  defaultTitleAccentColor, eventFields, formLink, isApplicationId, isPosterId, paymentAccountField, readEditedFormDetails, readFormDetails,
  readPublishedFormDetails, readTitleAccent, registrationPeriodFields, registrationRounds, retreatFormsPath, retreatNameField, titleAccentField,
  teacherAttendanceLink, type PublishedRetreatFormDetails,
} from "@/features/retreatApplication/forms";
import { maxPosterBytes, posterTypes, retreatPosterUrl } from "@/features/retreatApplication/poster";

type SavedForm = { id: string; title: string; open: boolean; deleted?: boolean; createdAt?: number };
type FormList = Record<string, Omit<SavedForm, "id">>;
const responseSheetId = (formId: string) => `retreat-response-sheet-${formId}`;
const responseTabs = [
  { key: "student", label: "학생 응답" },
  { key: "teacher", label: "교사 응답" },
] as const;

const [titleField, ...bodyFields] = eventFields;
const builderFields = [retreatNameField, titleField, titleAccentField, ...bodyFields] as const;
type BuilderFieldKey = (typeof builderFields)[number]["key"];
const placeholders: Partial<Record<BuilderFieldKey, string>> = {
  retreatName: "예: 2026 고등부 여름수련회",
  title: "예: Do you love me?",
};

function formFieldError(values: Record<string, unknown>) {
  if (!values.dates) return "달력에서 일정의 시작일과 종료일을 선택해 주세요.";
  if (typeof values.title === "string" && readTitleAccent(values, values.title.trim()) === null) {
    return "강조할 문구는 제목에 들어 있는 부분을 그대로 입력해 주세요.";
  }
  return "신청서의 모든 필수 항목을 제한 길이 안에서 작성해 주세요.";
}

class PosterUploadError extends Error {}

async function uploadPoster(retreatId: string, formId: string, file: File) {
  if (!posterTypes.some(type => type === file.type) || file.size === 0 || file.size > maxPosterBytes) {
    throw new PosterUploadError("4MB 이하의 JPG, PNG, WEBP 파일을 첨부해 주세요.");
  }
  const user = auth.currentUser;
  if (!user) throw new PosterUploadError("다시 로그인한 뒤 포스터를 첨부해 주세요.");
  try {
    const token = await user.getIdToken();
    const response = await fetch(retreatPosterUrl(retreatId, formId), {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": file.type },
      body: file,
    });
    const result = response.ok ? await response.json() : null;
    if (isPosterId(result?.posterId)) return result.posterId;
  } catch { /* 아래에서 포스터 업로드 실패를 안내한다. */ }
  throw new PosterUploadError("포스터를 첨부하지 못했습니다. 이미지 파일을 확인하고 다시 시도해 주세요.");
}

function ApplicationFields({ details, retreatName }: { details?: PublishedRetreatFormDetails; retreatName: string }) {
  const defaults: Partial<Record<BuilderFieldKey, string>> = { retreatName, ...details };
  const structured = details && "firstRegistrationDeadline" in details ? details : undefined;
  const previous = details && !("firstRegistrationDeadline" in details) ? details : undefined;
  return <>
    {builderFields.map(({ key, label, max }) => {
      if (key === "dates") return <RetreatApplicationDatePicker key={key} initialValue={defaults[key]} />;
      if (key === "titleAccent") return <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <label className="block space-y-2">
          <span className="block text-[19px] font-semibold">{label}</span>
          <input className="input block" name={key} maxLength={max} defaultValue={defaults[key]} placeholder="예: love me?" />
        </label>
        <label className="block space-y-2">
          <span className="block text-[19px] font-semibold">강조 색상</span>
          <input type="color" className="input block h-11 cursor-pointer" name="titleAccentColor"
            defaultValue={details?.titleAccentColor ?? defaultTitleAccentColor} />
        </label>
      </div>;
      return <label key={key} className="block space-y-2">
        <span className="block text-[19px] font-semibold">{label}</span>
        {key === "scripture"
          ? <textarea className="input block" name={key} rows={3} required maxLength={max} defaultValue={defaults[key]} />
          : <input className="input block" name={key} required maxLength={max}
              defaultValue={defaults[key]} placeholder={placeholders[key]} />}
      </label>;
    })}
    <div className="space-y-2">
      <label className="block space-y-2">
        <span className="block text-[19px] font-semibold">포스터 이미지 <small className="text-slate-500">선택</small></span>
        <input className="input block" type="file" name="poster" accept={posterTypes.join(",")} />
      </label>
      <p className="text-sm text-slate-500">JPG, PNG, WEBP · 4MB 이하 · 공유 신청서 안내 위에 표시됩니다.</p>
      {details?.posterId && <>
        <p className="text-sm">포스터가 첨부되어 있습니다. 새 파일을 선택하면 교체됩니다.</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="removePoster" /> 기존 포스터 삭제
        </label>
      </>}
    </div>
    <fieldset className="space-y-4">
      <legend className="text-[19px] font-semibold">입금 및 회비</legend>
      {previous && <div className="space-y-2 rounded-lg bg-[var(--color-surface-hover)] p-3 text-sm">
        <p className="font-semibold">기존 등록 안내</p>
        {"paymentSchedule" in previous
          ? <p className="whitespace-pre-wrap">{previous.paymentSchedule}</p>
          : <dl>{registrationPeriodFields.map(({ key, label }) => <div key={key}>
            <dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap">{previous[key]}</dd>
          </div>)}</dl>}
        <p>1차와 2차의 마감일과 회비를 모두 입력하면 기존 안내가 새 항목으로 바뀝니다.</p>
      </div>}
      <div className="grid gap-4 sm:grid-cols-2">
        {registrationRounds.map(({ label, deadline, fee }) => <fieldset key={label}
          className="min-w-0 space-y-3 rounded-lg border border-[var(--color-border)] p-3">
          <legend className="px-1 font-semibold">{label}</legend>
          <RetreatApplicationDatePicker label="마감일" name={deadline.key} single
            initialValue={structured?.[deadline.key]} />
          <label className="block space-y-2">
            <span className="block text-[19px] font-semibold">회비 (원)</span>
            <input className="input block" name={fee.key} inputMode="numeric" pattern="[0-9]+" maxLength={fee.max}
              required={!previous} defaultValue={structured?.[fee.key]} />
          </label>
        </fieldset>)}
      </div>
      <label className="block space-y-2">
        <span className="block text-[19px] font-semibold">{paymentAccountField.label}</span>
        <input className="input block" name={paymentAccountField.key} maxLength={paymentAccountField.max}
          required defaultValue={details?.paymentAccount} />
      </label>
    </fieldset>
  </>;
}

function ApplicationResponseSheet({ retreatId, form }: { retreatId: string; form: SavedForm }) {
  const [activeTab, setActiveTab] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const sheetId = responseSheetId(form.id);

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const last = responseTabs.length - 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? last
      : (activeTab + (event.key === "ArrowRight" ? 1 : last)) % responseTabs.length;
    setActiveTab(next);
    tabRefs.current[next]?.focus();
  }

  return <section id={sheetId} aria-label="신청 응답 시트"
    className="flex min-w-0 flex-col gap-3 @5xl:col-start-2 @5xl:row-start-1 @5xl:row-end-3">
    <div className="segment" role="tablist" aria-label="응답 유형" onKeyDown={handleTabKeyDown}>
      {responseTabs.map(({ key, label }, index) => <button key={key} ref={el => { tabRefs.current[index] = el; }}
        type="button" role="tab" id={`${sheetId}-${key}-tab`} aria-controls={`${sheetId}-${key}-panel`}
        aria-selected={activeTab === index} tabIndex={activeTab === index ? 0 : -1}
        onClick={() => setActiveTab(index)}>{label}</button>)}
    </div>
    {responseTabs.map(({ key }, index) => <div key={key} role="tabpanel" id={`${sheetId}-${key}-panel`}
      aria-labelledby={`${sheetId}-${key}-tab`} hidden={activeTab !== index} tabIndex={activeTab === index ? 0 : -1}>
      {activeTab === index && (key === "student"
        ? <RetreatApplicationResponses retreatId={retreatId} formId={form.id} title={form.title} />
        : <RetreatTeacherAttendanceResponses retreatId={retreatId} formId={form.id} />)}
    </div>)}
  </section>;
}

export default function RetreatApplicationBuilder({ retreatId, retreatName }: {
  retreatId: string;
  retreatName: string;
}) {
  const [forms, setForms] = useState<SavedForm[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<{ id: string; original: PublishedRetreatFormDetails }>();
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  const [createVersion, setCreateVersion] = useState(0);
  const [operation, setOperation] = useState<"create" | "save" | "close" | "delete">();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const pendingId = useRef<string | null>(null);
  const running = useRef(false);
  const editor = useRef<HTMLFormElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const { uiConfirm } = useUI();
  const busy = operation !== undefined;

  useEffect(() => {
    if (editing) editor.current?.querySelector<HTMLInputElement>('input[name="title"]')?.focus();
    else editButton.current?.focus();
  }, [editing]);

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
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const poster = (event.currentTarget.elements.namedItem("poster") as HTMLInputElement).files?.[0];
    const details = readFormDetails(values);
    if (!details) {
      setError(formFieldError(values));
      return;
    }
    const id = pendingId.current ??= crypto.randomUUID();
    running.current = true;
    setOperation("create");
    setError("");
    setMessage("");
    try {
      const posterId = poster ? await uploadPoster(retreatId, id, poster) : undefined;
      // 저장 확인을 받지 못했더라도 같은 ID로 재시도한다.
      await saveRetreatApplicationForm(retreatId, id, { ...details, posterId });
      pendingId.current = null;
      setCreateVersion(version => version + 1);
      setMessage("학생 신청서와 교사 참석확인서를 만들었습니다.");
    } catch (error) {
      setError(error instanceof PosterUploadError ? error.message : "신청서를 만들지 못했습니다. 입력 내용을 그대로 두고 다시 시도해 주세요.");
    } finally {
      running.current = false;
      setOperation(undefined);
    }
  }

  function startEdit(form: SavedForm, button: HTMLButtonElement) {
    const original = readPublishedFormDetails(form);
    setMessage("");
    setError("");
    if (!original) {
      setError("신청서 정보를 불러오지 못했습니다. 목록을 새로고침해 주세요.");
      return;
    }
    editButton.current = button;
    setEditing({ id: form.id, original });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || running.current || status !== "ready") return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const poster = (event.currentTarget.elements.namedItem("poster") as HTMLInputElement).files?.[0];
    const details = readEditedFormDetails(values, editing.original);
    if (!details) {
      setError(formFieldError(values));
      return;
    }
    running.current = true;
    setOperation("save");
    setError("");
    setMessage("");
    try {
      const posterId = poster ? await uploadPoster(retreatId, editing.id, poster)
        : values.removePoster ? undefined : editing.original.posterId;
      const saved = await changeRetreatApplicationForm(retreatId, editing.id, { original: editing.original, details: { ...details, posterId } });
      if (!saved) {
        setError("다른 곳에서 신청서가 변경되었거나 삭제되었습니다. 최신 내용을 확인해 주세요.");
        return;
      }
      setEditing(undefined);
      setMessage("신청서 내용을 수정했습니다.");
    } catch (error) {
      setError(error instanceof PosterUploadError ? error.message : "수정 내용을 저장하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      running.current = false;
      setOperation(undefined);
    }
  }

  async function manage(form: SavedForm, action: "close" | "delete") {
    if (running.current || status !== "ready") return;
    const deleting = action === "delete";
    if (deleting && !await uiConfirm(`‘${form.title}’ 신청서를 삭제할까요? 학생과 교사의 공유 링크가 닫힙니다. 기존 응답은 ‘삭제한 신청서’에서 볼 수 있습니다.`)) return;
    if (running.current) return;
    running.current = true;
    setOperation(action);
    setError("");
    setMessage("");
    try {
      const saved = await changeRetreatApplicationForm(retreatId, form.id, action);
      if (!saved) {
        setError("신청서가 변경되었거나 이미 삭제되었습니다. 목록을 확인해 주세요.");
        return;
      }
      setMessage(deleting ? "신청서를 삭제했습니다." : "학생과 교사 접수를 마감했습니다.");
    } catch {
      setError(deleting ? "신청서를 삭제하지 못했습니다. 다시 시도해 주세요." : "접수를 마감하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      running.current = false;
      setOperation(undefined);
    }
  }

  function renderForms(rows: SavedForm[]) {
    return <ul className="space-y-3">
      {rows.map(form => <li key={form.id} className="flex flex-wrap items-center gap-2">
        <strong className="mr-auto">{form.title}</strong>
        {!form.deleted && <>
          <Link className="btn-secondary" href={formLink(retreatId, form.id)} prefetch={false}
            target="_blank" rel="noreferrer">신청서 열기</Link>
          <Link className="btn-secondary" href={teacherAttendanceLink(retreatId, form.id)} prefetch={false}
            target="_blank" rel="noreferrer">교사 참석확인서 열기</Link>
        </>}
        <button type="button" className="btn-secondary" aria-expanded={selectedId === form.id && status === "ready"}
          aria-controls={selectedId === form.id && status === "ready" ? responseSheetId(form.id) : undefined}
          onClick={() => setSelectedId(id => id === form.id ? undefined : form.id)}>
          {selectedId === form.id ? "응답 시트 닫기" : "응답 시트 보기"}
        </button>
        {!form.deleted && <>
          <button type="button" className="btn-secondary" disabled={busy || status !== "ready" || !!editing}
            onClick={event => startEdit(form, event.currentTarget)}>수정</button>
          {form.open && <button type="button" className="btn-secondary" disabled={busy || status !== "ready"}
            onClick={() => void manage(form, "close")}>접수 마감</button>}
          <button type="button" className="btn-danger" disabled={busy || status !== "ready" || editing?.id === form.id}
            onClick={() => void manage(form, "delete")}>삭제</button>
        </>}
      </li>)}
    </ul>;
  }

  const activeForms = forms.filter(form => !form.deleted);
  const deletedForms = forms.filter(form => form.deleted);
  const selectedForm = status === "ready" ? forms.find(form => form.id === selectedId) : undefined;
  return (
    <main className={`@container mx-auto px-4 py-6 ${selectedForm ? "max-w-[100rem]" : "max-w-6xl"}`}>
      <div className={`grid items-start gap-5 ${selectedForm ? "@5xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @5xl:grid-rows-[auto_1fr]" : ""}`}>
        <div className="mx-auto w-full min-w-0 max-w-3xl space-y-5 @5xl:col-start-1 @5xl:row-start-1">
          <h2 className="page-title">수련회 신청서</h2>
          <p className="text-sm text-slate-500">학생 신청서와 교사 참석확인서 링크를 각각 공유하세요. 제출된 응답은 응답 시트에서 확인할 수 있습니다.</p>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="text-sm">{message}</p>}
          {status === "failed" && <button type="button" className="btn-secondary"
            onClick={() => { setStatus("loading"); setRetry(value => value + 1); }}>신청서 목록 다시 불러오기</button>}
          {activeForms.length > 0 && <section className="card space-y-3 p-4" aria-label="생성한 신청서">{renderForms(activeForms)}</section>}
          {deletedForms.length > 0 && <details className="card space-y-3 p-4">
            <summary className="cursor-pointer font-semibold">삭제한 신청서</summary>
            {renderForms(deletedForms)}
          </details>}
        </div>
        {selectedForm && <ApplicationResponseSheet key={selectedForm.id} retreatId={retreatId} form={selectedForm} />}
        <div className="mx-auto w-full min-w-0 max-w-3xl @5xl:col-start-1 @5xl:row-start-2">
          <form key={createVersion} onSubmit={create} className="card space-y-4 p-4 sm:p-6" aria-label="신청서 만들기" hidden={!!editing}>
            <fieldset disabled={busy || status !== "ready"} className="space-y-4">
              <ApplicationFields retreatName={retreatName} />
              <button type="submit" className="btn-primary">{operation === "create" ? "생성 중…" : "생성"}</button>
            </fieldset>
          </form>
          {editing && <form ref={editor} onSubmit={save} className="card space-y-4 p-4 sm:p-6" aria-label="신청서 수정">
            <h3 className="font-semibold">신청서 수정</h3>
            <fieldset disabled={busy || status !== "ready"} className="space-y-4">
              <ApplicationFields details={editing.original} retreatName={retreatName} />
              <button type="submit" className="btn-primary">{operation === "save" ? "저장 중…" : "수정 저장"}</button>
            </fieldset>
            <button type="button" className="btn-secondary" disabled={busy}
              onClick={() => { setEditing(undefined); setError(""); }}>수정 취소</button>
          </form>}
        </div>
      </div>
    </main>
  );
}
