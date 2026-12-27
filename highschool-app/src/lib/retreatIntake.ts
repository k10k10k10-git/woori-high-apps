import { GRADES, PARTS } from "@/features/retreatApplication/application";
import { isApplicationId } from "@/features/retreatApplication/forms";
import { readInsuranceCiphertext } from "@/features/retreatApplication/insuranceCrypto";
import { normalizeName, stripSuffix } from "./studentMatcher";
import type { Student } from "./types";

export type RetreatIntakeIdentity = { name: string; phone: string; part: string; grade: string; classNo: string };

export type RetreatIntakeRow = {
  formId: string;
  responseId: string;
  formTitle: string;
  identity: RetreatIntakeIdentity;
  originalIdentity: RetreatIntakeIdentity;
  gender: string;
  guardianPhone: string;
  originalGuardianPhone: string;
  guardianPhoneCorrected?: true;
  insurance: string;
  insuranceSealed: boolean;
  notes: string;
  consent: boolean;
  submittedAt: number;
  participantId?: string;
  studentId?: string;
  linkPending?: boolean;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function readRetreatIntakeParticipantIds(responses: unknown): Set<string> {
  const ids = new Set<string>();
  for (const form of Object.values(record(responses))) {
    for (const response of Object.values(record(form))) {
      const id = text(record(record(response).rosterLink).participantId);
      if (id) ids.add(id);
    }
  }
  return ids;
}

function mobile(value: unknown) {
  const parts = text(value).normalize("NFKC").match(/^(?:010|\+82[ .-]*10)[ .-]?(\d{4})[ .-]?(\d{4})$/);
  return parts ? `010-${parts[1]}-${parts[2]}` : "";
}

function reportedPhone(value: unknown) {
  return text(value) === "없음" ? "없음" : mobile(value);
}

export function normalizeRetreatIntakeGuardianPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.trim() ? mobile(value) || null : "";
}

export function normalizeRetreatIntakeIdentity(value: unknown): RetreatIntakeIdentity | null {
  const raw = record(value);
  if (typeof raw.name !== "string" || typeof raw.phone !== "string") return null;
  const name = raw.name.trim().normalize("NFC");
  const phone = reportedPhone(raw.phone);
  const part = text(raw.part);
  const grade = text(raw.grade);
  const classInput = text(raw.classNo).normalize("NFKC");
  const classNo = Number(classInput);
  if (!name || name.length > 40 || !/^[\p{L}\p{M} .·'’-]+$/u.test(name) || !/\p{L}/u.test(name)) return null;
  if (raw.phone.trim() && !phone) return null;
  if (!PARTS.some(value => value === part) || !GRADES.some(value => value === grade)
    || !/^\d+$/.test(classInput) || !Number.isSafeInteger(classNo) || classNo < 1) return null;
  return { name, phone, part, grade, classNo: String(classNo) };
}

export function readRetreatIntakeRows(forms: unknown, responses: unknown): RetreatIntakeRow[] {
  const responsesByForm = record(responses);
  const rows: RetreatIntakeRow[] = [];
  for (const [formId, value] of Object.entries(record(forms))) {
    const form = record(value);
    const formTitle = text(form.title);
    if (!isApplicationId(formId) || !formTitle || form.deleted === true) continue;
    for (const [responseId, saved] of Object.entries(record(responsesByForm[formId]))) {
      const response = record(saved);
      const submittedAt = response.submittedAt;
      if (!isApplicationId(responseId) || !text(response.name)
        || typeof submittedAt !== "number" || !Number.isFinite(new Date(submittedAt).getTime())) continue;
      const originalIdentity = {
        name: text(response.name).normalize("NFC"),
        phone: reportedPhone(response.studentPhone),
        part: text(response.part),
        grade: text(response.grade),
        classNo: text(response.classNo),
      };
      const correction = record(response.rosterIdentity);
      const identity = normalizeRetreatIntakeIdentity(correction) ?? originalIdentity;
      const originalGuardianPhone = normalizeRetreatIntakeGuardianPhone(response.guardianPhone) ?? "";
      const correctedGuardianPhone = normalizeRetreatIntakeGuardianPhone(correction.guardianPhone);
      const consent = response.consent === true;
      const insuranceSealed = response.insurance === "yes" && consent
        && Number.isFinite(record(response.encryptedInsurance).consentedAt) && !!readInsuranceCiphertext(response.encryptedInsurance);
      const link = record(response.rosterLink);
      const participantId = text(link.participantId);
      const studentId = text(link.studentId);
      rows.push({
        formId, responseId, formTitle, identity, originalIdentity, submittedAt,
        gender: text(response.gender), guardianPhone: correctedGuardianPhone ?? originalGuardianPhone, originalGuardianPhone,
        ...(correctedGuardianPhone !== null ? { guardianPhoneCorrected: true } : {}),
        insurance: text(response.insurance), insuranceSealed, notes: text(response.notes), consent,
        ...(participantId ? { participantId } : {}),
        ...(studentId ? { studentId } : {}),
        ...(link.pending === true ? { linkPending: true } : {}),
      });
    }
  }
  return rows.sort((a, b) => b.submittedAt - a.submittedAt
    || a.formId.localeCompare(b.formId) || a.responseId.localeCompare(b.responseId));
}

function comparableName(value: string) {
  return stripSuffix(normalizeName(value.normalize("NFC")));
}

export function retreatIntakeDifferences(identity: RetreatIntakeIdentity, student: Student) {
  const differences: Array<"이름" | "소속 반" | "학생 전화번호"> = [];
  const name = comparableName(identity.name);
  const rosterName = comparableName(text(student.name));
  if (name && rosterName && name !== rosterName) differences.push("이름");

  const affiliation = [[identity.part, student.buNum], [identity.grade, student.grade], [identity.classNo, student.class]] as const;
  if (affiliation.some(([submitted, roster]) => /^\d+$/.test(submitted) && Number(submitted) > 0
    && typeof roster === "number" && Number.isInteger(roster) && roster > 0 && Number(submitted) !== roster)) differences.push("소속 반");

  const phone = reportedPhone(identity.phone);
  const rosterPhone = reportedPhone(student.phone);
  if (phone && rosterPhone && phone !== rosterPhone) differences.push("학생 전화번호");
  return differences;
}

export function matchRetreatIntake(identity: RetreatIntakeIdentity, students: Record<string, Student>) {
  const name = comparableName(identity.name);
  const phone = mobile(identity.phone);
  const candidates = Object.values(students).flatMap(student => {
    const sameName = !!name && name === comparableName(text(student.name));
    const samePhone = !!phone && phone === mobile(student.phone);
    if (!sameName && !samePhone) return [];
    const sameClass = identity.part === String(student.buNum) && identity.grade === String(student.grade)
      && identity.classNo === String(student.class);
    return [{ student, samePhone, score: Number(sameName) + Number(samePhone) + Number(sameClass) }];
  }).sort((a, b) => b.score - a.score || Number(b.samePhone) - Number(a.samePhone) || a.student.name.localeCompare(b.student.name, "ko")
    || a.student.id.localeCompare(b.student.id));
  const best = candidates[0];
  const comparison = best && best.score >= 2 && candidates[1]?.score !== best.score ? best.student : null;
  return { student: best?.score === 3 ? comparison : null, candidates: candidates.map(candidate => candidate.student), comparison };
}
