"use client";

import { useEffect, useState, type FormEvent } from "react";
import OverlayShell from "@/components/OverlayShell";
import {
  formatApplicationMobileInput, GENDERS, GRADES, PARTS, type ApplicationStudentDetails,
} from "@/features/retreatApplication/application";
import { getParticipantApplicationEdit, saveParticipantApplicationEdit, type ParticipantApplicationEdit } from "@/lib/db";

type Props = {
  retreatId: string;
  year: number;
  participantKey: string;
  formId: string;
  onClose: () => void;
  onSaved: (matched: boolean) => void;
};

export default function ParticipantApplicationDialog({ retreatId, year, participantKey, formId, onClose, onSaved }: Props) {
  const [edit, setEdit] = useState<ParticipantApplicationEdit>();
  const [draft, setDraft] = useState<ApplicationStudentDetails>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void getParticipantApplicationEdit(retreatId, participantKey, formId).then(result => {
      if (!active) return;
      setEdit(result);
      setDraft(result.original);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "신청 정보를 불러오지 못했습니다.");
    });
    return () => { active = false; };
  }, [retreatId, participantKey, formId]);

  function change(field: keyof ApplicationStudentDetails, value: string) {
    setDraft(previous => previous && ({ ...previous, [field]: value }));
    setError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || !draft || saving) return;
    setSaving(true);
    setError("");
    try {
      onSaved(await saveParticipantApplicationEdit(retreatId, year, edit, draft));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "수정한 정보를 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <OverlayShell label="신청 정보 수정" onClose={() => { if (!saving) onClose(); }}
      closeOnBackdrop={!saving} panelClassName="card w-full max-w-md max-h-[90vh] overflow-y-auto p-5">
      <h2 className="mb-2 text-lg font-semibold">신청 정보 수정</h2>
      {!draft && !error && <p role="status">원본 응답을 확인하고 있습니다.</p>}
      <form onSubmit={save} className="space-y-4">
        {draft && <fieldset className="space-y-3" disabled={saving}>
          <p className="text-sm text-[var(--color-text-secondary)]">저장하면 신청 접수와 응답 시트에 함께 반영됩니다.</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium">이름
              <input className="input mt-1" required maxLength={40} value={draft.name}
                onChange={event => change("name", event.target.value)} />
            </label>
            <label className="text-sm font-medium">성별
              <select className="input mt-1" required value={draft.gender} onChange={event => change("gender", event.target.value)}>
                <option value="">선택</option>
                {GENDERS.map(value => <option value={value} key={value}>{value}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="text-sm font-medium">부서
              <select className="input mt-1" required value={draft.part} onChange={event => change("part", event.target.value)}>
                <option value="">선택</option>
                {PARTS.map(value => <option value={value} key={value}>{value}부</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">학년
              <select className="input mt-1" required value={draft.grade} onChange={event => change("grade", event.target.value)}>
                <option value="">선택</option>
                {GRADES.map(value => <option value={value} key={value}>{value}학년</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">반
              <input className="input mt-1" required type="number" min={1} max={99} value={draft.classNo}
                onChange={event => change("classNo", event.target.value)} />
            </label>
          </div>
          <label className="block text-sm font-medium">학생 연락처
            <input className="input mt-1" type="tel" inputMode="numeric" autoComplete="off"
              required disabled={draft.studentPhone === "없음"} value={draft.studentPhone === "없음" ? "" : draft.studentPhone}
              onChange={event => change("studentPhone", formatApplicationMobileInput(event.target.value))} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.studentPhone === "없음"}
              onChange={event => change("studentPhone", event.target.checked ? "없음" : "")} />
            학생 휴대전화 없음
          </label>
          <label className="block text-sm font-medium">보호자 연락처
            <input className="input mt-1" type="tel" inputMode="numeric" autoComplete="off" required value={draft.guardianPhone}
              onChange={event => change("guardianPhone", formatApplicationMobileInput(event.target.value))} />
          </label>
        </fieldset>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={saving} onClick={onClose}>취소</button>
          {draft && <button type="submit" className="btn-primary" disabled={saving || JSON.stringify(draft) === JSON.stringify(edit?.original)}>
            {saving ? "저장 중…" : "저장"}
          </button>}
        </div>
      </form>
    </OverlayShell>
  );
}
