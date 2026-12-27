import { get, ref } from "@/lib/rtdb";
import { auditedUpdate } from "@/features/activityLog/write";
import { normalizeApplicationStudent, validateApplicationStudent, type ApplicationStudentDetails } from "@/features/retreatApplication/application";
import { formResponsesPath, isApplicationId, isRetreatId, retreatFormPath } from "@/features/retreatApplication/forms";
import { readApplicationResponseSheet } from "@/features/retreatApplication/responses";
import { db } from "../firebase";
import { paths } from "../paths";
import { mergeParticipantContacts, type ParticipantContact } from "../participantPrivacy";
import { normalizeName, stripSuffix } from "../studentMatcher";
import type { Participant } from "../types";
import { getParticipants } from "./participants";
import { getApplicationResponse, getApplicationResponseParticipants } from "./private";
import { getRetreatStudentsByYear } from "./students";

export type ParticipantApplicationEdit = {
  key: string;
  formId: string;
  responseId: string;
  submittedAt: number;
  original: ApplicationStudentDetails;
  rosterIdentity: string;
};

function rosterIdentity(participant: Participant) {
  const { name, gender, bu, grade, class: classNo, registeredAt, studentId } = participant;
  return JSON.stringify([name, gender, bu, grade, classNo, registeredAt, studentId ?? null]);
}

function digits(phone: string | null | undefined) {
  return (phone ?? "").replace(/\D/g, "");
}

function sameSubmittedRosterRow(participant: Participant, imported: Participant) {
  return participant.registeredAt === imported.registeredAt
    && participant.name === imported.name && participant.gender === imported.gender
    && participant.bu === imported.bu && participant.grade === imported.grade && participant.class === imported.class;
}

export function sameImportedApplication(participant: Participant, imported: Participant) {
  return sameSubmittedRosterRow(participant, imported)
    && digits(participant.phone) === digits(imported.phone) && digits(participant.pPhone) === digits(imported.pPhone);
}

export function hasDifferentContact(left?: string | null, right?: string | null) {
  const first = digits(left);
  const second = digits(right);
  return !!first && !!second && first !== second;
}

export async function getParticipantApplicationEdit(retreatId: string, key: string, formId: string): Promise<ParticipantApplicationEdit> {
  if (!isRetreatId(retreatId) || !isRetreatId(key) || !isApplicationId(formId)) {
    throw new Error("수정할 신청 정보를 확인해 주세요.");
  }
  const [rosterSnap, contactSnap, formSnap] = await Promise.all([
    get(ref(db, paths.participant(retreatId, key))),
    get(ref(db, paths.participantContact(retreatId, key))),
    get(ref(db, retreatFormPath(retreatId, formId))),
  ]);
  const participant = rosterSnap.val() as Participant | null;
  if (!participant) throw new Error("명단이 변경됐습니다. 최신 명단에서 다시 열어 주세요.");
  if (!readApplicationResponseSheet(formId, formSnap.val())) throw new Error("연결된 신청서를 확인해 주세요.");
  const contact = contactSnap.val() as ParticipantContact | null;
  let link = contact?.applicationResponse;
  if (!link) {
    // 매칭된 명단의 연락처는 출석부 값으로 채워질 수 있어 원본을 특정할 때 사용하지 않는다.
    const roster = mergeParticipantContacts({ [key]: participant }, { [key]: contact ?? {} })[key];
    const sameRow = roster.studentId ? sameSubmittedRosterRow : sameImportedApplication;
    const matches = (await getApplicationResponseParticipants(retreatId, formId)).filter(row => sameRow(roster, row));
    if (matches.length === 1) link = matches[0].applicationResponse;
  }
  if (!link || link.formId !== formId) {
    throw new Error("이 행의 원본 응답을 특정할 수 없습니다. 연결한 응답 시트의 동기화 결과를 확인해 주세요.");
  }
  const answer = await getApplicationResponse(retreatId, formId, link.responseId);
  if (!answer || answer.consent !== true) throw new Error("원본 응답을 찾을 수 없습니다. 시트 연결을 확인해 주세요.");
  return {
    key,
    formId,
    responseId: answer.id,
    submittedAt: answer.submittedAt,
    original: normalizeApplicationStudent({
      name: answer.name, gender: answer.gender ?? "", part: answer.part ?? "", grade: answer.grade ?? "", classNo: answer.classNo ?? "",
      studentPhone: answer.studentPhone ?? "", guardianPhone: answer.guardianPhone ?? "",
    }),
    rosterIdentity: rosterIdentity(participant),
  };
}

export async function saveParticipantApplicationEdit(
  retreatId: string, year: number, expected: ParticipantApplicationEdit, input: ApplicationStudentDetails,
): Promise<boolean> {
  const student = normalizeApplicationStudent(input);
  const [validationError] = Object.values(validateApplicationStudent(student));
  if (validationError) throw new Error(validationError);

  const [current, participants] = await Promise.all([
    getParticipantApplicationEdit(retreatId, expected.key, expected.formId),
    getParticipants(retreatId),
  ]);
  const roster = participants[current.key];
  if (!roster || rosterIdentity(roster) !== current.rosterIdentity || current.rosterIdentity !== expected.rosterIdentity
    || current.responseId !== expected.responseId || current.submittedAt !== expected.submittedAt
    || JSON.stringify(current.original) !== JSON.stringify(expected.original)) {
    throw new Error("신청 정보가 변경됐습니다. 수정 창을 다시 열어 최신 정보를 확인해 주세요.");
  }

  let newStudentId: string | undefined;
  if (!roster.studentId) {
    const students = await getRetreatStudentsByYear(retreatId, year);
    const name = normalizeName(student.name);
    const phone = digits(student.studentPhone);
    const candidates = Object.values(students).filter(candidate =>
      candidate.buNum === Number(student.part) && candidate.grade === Number(student.grade) && candidate.class === Number(student.classNo)
        && stripSuffix(normalizeName(candidate.name)) === stripSuffix(name) && !hasDifferentContact(phone, candidate.phone),
    );
    const exactPhone = phone ? candidates.filter(candidate => digits(candidate.phone) === phone) : [];
    const eligible = exactPhone.length ? exactPhone : candidates;
    const exactName = eligible.filter(candidate => normalizeName(candidate.name) === name);
    const matches = exactName.length ? exactName : eligible;
    if (matches.length === 1 && !Object.values(participants).some(value => value.studentId === matches[0].id)) {
      newStudentId = matches[0].id;
    }
  }
  const responsePath = `${formResponsesPath(retreatId, current.formId)}/${current.responseId}`;
  const participantPath = paths.participant(retreatId, current.key);
  const contactPath = paths.participantContact(retreatId, current.key);

  await auditedUpdate(ref(db), {
    ...Object.fromEntries(Object.entries(student).map(([field, value]) => [`${responsePath}/${field}`, value])),
    [`${participantPath}/name`]: student.name,
    [`${participantPath}/gender`]: student.gender,
    [`${participantPath}/bu`]: `${student.part}부`,
    [`${participantPath}/grade`]: Number(student.grade),
    [`${participantPath}/class`]: Number(student.classNo),
    ...(newStudentId ? { [`${participantPath}/studentId`]: newStudentId } : {}),
    [`${contactPath}/phone`]: student.studentPhone === "없음" ? null : student.studentPhone,
    [`${contactPath}/pPhone`]: student.guardianPhone,
    [`${contactPath}/applicationResponse`]: { formId: current.formId, responseId: current.responseId },
  });
  return !!(roster.studentId || newStudentId);
}
