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

export type UnmatchedApplicationEdit = {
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

export function sameImportedApplication(participant: Participant, imported: Participant) {
  return participant.registeredAt === imported.registeredAt
    && participant.name === imported.name && participant.gender === imported.gender
    && participant.bu === imported.bu && participant.grade === imported.grade && participant.class === imported.class
    && digits(participant.phone) === digits(imported.phone) && digits(participant.pPhone) === digits(imported.pPhone);
}

export async function getUnmatchedApplicationEdit(retreatId: string, key: string, formId: string): Promise<UnmatchedApplicationEdit> {
  if (!isRetreatId(retreatId) || !isRetreatId(key) || !isApplicationId(formId)) {
    throw new Error("수정할 신청 정보를 확인해 주세요.");
  }
  const [rosterSnap, contactSnap, formSnap] = await Promise.all([
    get(ref(db, paths.participant(retreatId, key))),
    get(ref(db, paths.participantContact(retreatId, key))),
    get(ref(db, retreatFormPath(retreatId, formId))),
  ]);
  const participant = rosterSnap.val() as Participant | null;
  if (!participant || participant.studentId) throw new Error("명단이 변경됐습니다. 최신 명단에서 다시 열어 주세요.");
  if (!readApplicationResponseSheet(formId, formSnap.val())) throw new Error("연결된 신청서를 확인해 주세요.");
  const contact = contactSnap.val() as ParticipantContact | null;
  let link = contact?.applicationResponse;
  if (!link) {
    // 연결 ID가 없던 명단은 접수 시각과 기재 정보가 모두 일치하는 응답 한 건만 연결한다.
    const roster = mergeParticipantContacts({ [key]: participant }, { [key]: contact ?? {} })[key];
    const matches = (await getApplicationResponseParticipants(retreatId, formId)).filter(row => sameImportedApplication(roster, row));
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

export async function saveUnmatchedApplicationEdit(
  retreatId: string, year: number, expected: UnmatchedApplicationEdit, input: ApplicationStudentDetails,
): Promise<boolean> {
  const student = normalizeApplicationStudent(input);
  const [validationError] = Object.values(validateApplicationStudent(student));
  if (validationError) throw new Error(validationError);

  const [current, students, participants] = await Promise.all([
    getUnmatchedApplicationEdit(retreatId, expected.key, expected.formId),
    getRetreatStudentsByYear(retreatId, year),
    getParticipants(retreatId),
  ]);
  const roster = participants[current.key];
  if (!roster || rosterIdentity(roster) !== current.rosterIdentity || current.rosterIdentity !== expected.rosterIdentity
    || current.responseId !== expected.responseId || current.submittedAt !== expected.submittedAt
    || JSON.stringify(current.original) !== JSON.stringify(expected.original)) {
    throw new Error("신청 정보가 변경됐습니다. 수정 창을 다시 열어 최신 정보를 확인해 주세요.");
  }

  const name = normalizeName(student.name);
  const phone = digits(student.studentPhone);
  const candidates = Object.values(students).filter(candidate =>
    candidate.buNum === Number(student.part) && candidate.grade === Number(student.grade) && candidate.class === Number(student.classNo)
      && stripSuffix(normalizeName(candidate.name)) === stripSuffix(name) && (!phone || !digits(candidate.phone) || phone === digits(candidate.phone)),
  );
  const exactPhone = phone ? candidates.filter(candidate => digits(candidate.phone) === phone) : [];
  const eligible = exactPhone.length ? exactPhone : candidates;
  const exactName = eligible.filter(candidate => normalizeName(candidate.name) === name);
  const matches = exactName.length ? exactName : eligible;
  const match = matches.length === 1 && !Object.values(participants).some(value => value.studentId === matches[0].id)
    ? matches[0] : undefined;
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
    [`${participantPath}/studentId`]: match?.id ?? null,
    [`${contactPath}/phone`]: student.studentPhone === "없음" ? null : student.studentPhone,
    [`${contactPath}/pPhone`]: student.guardianPhone,
    [`${contactPath}/applicationResponse`]: { formId: current.formId, responseId: current.responseId },
  });
  return !!match;
}
