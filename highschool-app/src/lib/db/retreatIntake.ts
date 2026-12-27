import { auditedRunTransaction, auditedUpdate } from "@/features/activityLog/write";
import { formResponsesPath, isApplicationId, isRetreatId, retreatFormPath } from "@/features/retreatApplication/forms";
import { db } from "@/lib/firebase";
import { paths } from "@/lib/paths";
import {
  normalizeRetreatIntakeGuardianPhone, normalizeRetreatIntakeIdentity, readRetreatIntakeRows,
  type RetreatIntakeIdentity, type RetreatIntakeRow,
} from "@/lib/retreatIntake";
import { get, ref } from "@/lib/rtdb";
import { isValidKey } from "@/lib/rtdb/path";
import type { Student } from "@/lib/types";
import { getParticipants } from "./participants";

const changed = "신청 정보가 변경되었습니다. 최신 정보로 다시 확인해 주세요.";
const sameIdentity = (left: RetreatIntakeIdentity, right: RetreatIntakeIdentity) =>
  left.name === right.name && left.phone === right.phone
  && left.part === right.part && left.grade === right.grade && left.classNo === right.classNo;

async function getResponseContext(retreatId: string, base: RetreatIntakeRow) {
  const { formId, responseId } = base;
  if (!isRetreatId(retreatId) || !isApplicationId(formId) || !isApplicationId(responseId)) throw new Error(changed);
  const form = (await get(ref(db, retreatFormPath(retreatId, formId)))).val();
  const responsePath = `${formResponsesPath(retreatId, formId)}/${responseId}`;
  function read(current: unknown) {
    const [row] = readRetreatIntakeRows({ [formId]: form }, { [formId]: { [responseId]: current } });
    return row && sameIdentity(row.identity, base.identity) && row.guardianPhone === base.guardianPhone
      && row.guardianPhoneCorrected === base.guardianPhoneCorrected ? row : null;
  }
  return { responsePath, read };
}

export async function saveRetreatIntakeIdentity(
  retreatId: string, base: RetreatIntakeRow, identity: RetreatIntakeIdentity, guardianPhone: string,
): Promise<void> {
  const normalized = normalizeRetreatIntakeIdentity(identity);
  if (!normalized) throw new Error("이름, 반, 학생 본인 전화번호를 확인해 주세요.");
  const guardian = normalizeRetreatIntakeGuardianPhone(guardianPhone);
  if (guardian === null) throw new Error("보호자 전화번호를 확인해 주세요.");
  const { responsePath, read } = await getResponseContext(retreatId, base);
  const result = await auditedRunTransaction(ref(db, responsePath), (current) => {
    const row = read(current);
    if (!row) return undefined;
    const keepCorrection = row.guardianPhoneCorrected && guardian === row.guardianPhone;
    const rosterIdentity = keepCorrection || guardian !== row.originalGuardianPhone
      ? { ...normalized, guardianPhone: guardian } : normalized;
    return { ...current, rosterIdentity };
  }, { applyLocally: false });
  if (!result.committed) throw new Error(changed);
}

export async function linkRetreatIntake(retreatId: string, base: RetreatIntakeRow, student: Student): Promise<void> {
  const newParticipantId = `online_${student.id}`;
  if (!isRetreatId(retreatId) || !isValidKey(student.id) || !isValidKey(newParticipantId)
    || (student.buNum !== 1 && student.buNum !== 2) || !Number.isInteger(student.grade) || student.grade < 1
    || !Number.isInteger(student.class) || student.class < 1) {
    throw new Error("연결할 학생의 학년과 반을 확인해 주세요.");
  }
  const [{ responsePath, read }, participants] = await Promise.all([
    getResponseContext(retreatId, base), getParticipants(retreatId),
  ]);
  const matchingIds = Object.keys(participants).filter((id) => participants[id]?.studentId === student.id);
  if (matchingIds.length > 1) throw new Error("같은 학생으로 연결된 참가자가 여러 명입니다. 참가자 명단을 먼저 확인해 주세요.");
  const existingId = matchingIds[0];
  const result = await auditedRunTransaction(ref(db, responsePath), (current) => {
    const row = read(current);
    if (!row) return undefined;
    if (row.studentId && row.studentId !== student.id) throw new Error("이 응답은 다른 학생에게 연결되어 있습니다.");
    if (row.participantId && existingId && row.participantId !== existingId) throw new Error(changed);
    const participantId = row.participantId ?? existingId ?? newParticipantId;
    if (!isValidKey(participantId) || (participants[participantId] && participants[participantId].studentId !== student.id)) {
      throw new Error("기존 참가자 연결을 확인해 주세요.");
    }
    // 여러 담당자가 다른 학생을 동시에 선택해도 먼저 확보한 참가자 키로만 이어진다.
    return row.participantId && row.studentId ? current
      : { ...current, rosterLink: { participantId, studentId: student.id, pending: true } };
  }, { applyLocally: false });
  const row = result.committed ? read(result.snapshot.val()) : null;
  if (!row?.participantId) throw new Error(changed);
  const participantId = row.participantId;
  const participantPath = paths.participant(retreatId, participantId);
  const contactPath = paths.participantContact(retreatId, participantId);
  const existing = participants[participantId];
  await auditedUpdate(ref(db), {
    [`${participantPath}/name`]: row.identity.name,
    [`${participantPath}/grade`]: student.grade,
    [`${participantPath}/class`]: student.class,
    [`${participantPath}/bu`]: `${student.buNum}부`,
    ...(!existing ? {
      [`${participantPath}/studentId`]: student.id,
      [`${participantPath}/gender`]: row.gender,
      [`${participantPath}/registeredAt`]: new Date(row.submittedAt).toISOString(),
    } : {}),
    ...(row.identity.phone ? {
      [`${contactPath}/phone`]: row.identity.phone === "없음" ? null : row.identity.phone,
      ...(existing?.phone != null ? { [`${participantPath}/phone`]: null } : {}),
    } : {}),
    ...(row.guardianPhone || row.guardianPhoneCorrected ? {
      [`${contactPath}/pPhone`]: row.guardianPhone || null,
      ...(existing?.pPhone != null ? { [`${participantPath}/pPhone`]: null } : {}),
    } : {}),
    [`${responsePath}/rosterLink`]: { participantId, studentId: student.id },
  });
}
