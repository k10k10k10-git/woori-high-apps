// Firebase 접근 단일 지점 — 컴포넌트에서 firebase 직접 import 금지 (모노레포 컨벤션).
// 쓰기는 전부 경로 지정 update/set(단일 문서) — 노드 전체 덮어쓰기 함수를 만들지 말 것.

import { ref, get, onValue } from "@/lib/rtdb";
import { auditedUpdate as update, auditedRemove as remove, auditedRunTransaction } from "@/features/activityLog/write";
import { db } from "@/lib/firebase";
import { paths } from "./paths";
import { refreshSemesterList } from "./semesterList";
export { getSemesterIds, getSemesters, refreshSemesterList, subscribeSemesters } from "./semesterList";
import {
  Application,
  ApplicationPrivate,
  ArchiveLink,
  AttendanceStatus,
  ClassInfo,
  CompletionEntry,
  CurriculumEntry,
  NewFriend,
  NewFriendPrivate,
  SemesterAttendanceScope,
  SemesterMeta,
  Session,
  SessionAttendance,
  StaffPerson,
  Team,
  TrainingClass,
} from "./types";
import { buildTeamRemovalUpdates } from "./teamRemoval";
import { buildTrainingClassRemovalUpdates } from "./trainingClass";
import { makeAppKey } from "./applicant";
import { buildApplicationPrivateUpdates } from "./applicationPrivate";
import type { SessionValue } from "./sessionKind";

import { snapToList } from "@/lib/db/core";
import { teamKeyFromName } from "@/features/teams/teamModel";


const nowISO = () => new Date().toISOString();
const newId = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

// ── 학기 ──────────────────────────────────────────────────────────────

export async function createSemester(id: string, title: string): Promise<void> {
  const meta: SemesterMeta = {
    title,
    completionRule: { minRate: 0.7 },
    createdAt: nowISO(),
  };
  await update(ref(db, paths.semesterMeta(id)), meta);
  refreshSemesterList();
}

/** 학기 전체 삭제 — 공개·비공개 노드를 한 번의 루트 update로 함께 지운다.
 *  되돌릴 수 없다. 화면에서 학기 ID를 직접 입력받아 확인한 뒤에만 호출한다. */
export async function removeSemester(sid: string): Promise<void> {
  await update(ref(db), {
    [paths.semester(sid)]: null,
    [paths.semesterPrivate(sid)]: null,
  });
  refreshSemesterList();
}

export async function updateSemesterMeta(id: string, partial: Partial<SemesterMeta>): Promise<void> {
  await update(ref(db, paths.semesterMeta(id)), partial);
}

export function subscribeSemesterMeta(
  sid: string,
  cb: (meta: SemesterMeta | null) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.semesterMeta(sid)), (s) => cb(s.val()), onError);
}

// ── 팀 ────────────────────────────────────────────────────────────────

export function subscribeTeams(
  sid: string,
  cb: (teams: Team[]) => void,
  onError?: (e: Error) => void,
) {
  return onValue(
    ref(db, paths.teams(sid)),
    (s) => cb(snapToList<Team>(s).sort((a, b) => a.order - b.order)),
    onError,
  );
}

export async function addTeam(sid: string, name: string, color: string, order: number): Promise<void> {
  await update(ref(db, paths.team(sid, newId())), {
    name,
    color,
    order,
    ...(teamKeyFromName(name) ? { teamKey: teamKeyFromName(name) } : {}),
  });
}

export async function updateTeam(sid: string, teamId: string, partial: Partial<Omit<Team, "id">>): Promise<void> {
  await update(ref(db, paths.team(sid, teamId)), partial.name && teamKeyFromName(partial.name)
    ? { ...partial, teamKey: teamKeyFromName(partial.name) }
    : partial);
}

export async function removeTeam(sid: string, teamId: string): Promise<void> {
  const applicationsSnap = await get(ref(db, paths.applications(sid)));
  const applications = applicationsSnap.exists()
    ? applicationsSnap.val() as Record<string, Omit<Application, "id">>
    : {};
  await update(ref(db), buildTeamRemovalUpdates(sid, teamId, applications));
}

// ── 훈련 반 ────────────────────────────────────────────────────────────
// 사역팀(teams)과 같은 형태지만 다른 축이다. 신청자는 훈련 반 + 사역팀 지망을 함께 가진다.

export function subscribeTrainingClasses(
  sid: string,
  cb: (classes: TrainingClass[]) => void,
  onError?: (e: Error) => void,
) {
  return onValue(
    ref(db, paths.trainingClasses(sid)),
    (s) => cb(snapToList<TrainingClass>(s).sort((a, b) => a.order - b.order)),
    onError,
  );
}

export async function addTrainingClass(sid: string, name: string, color: string, order: number): Promise<void> {
  await update(ref(db, paths.trainingClass(sid, newId())), { name, color, order });
}

export async function updateTrainingClass(
  sid: string,
  classId: string,
  partial: Partial<Omit<TrainingClass, "id">>,
): Promise<void> {
  await update(ref(db, paths.trainingClass(sid, classId)), partial);
}

export async function removeTrainingClass(sid: string, classId: string): Promise<void> {
  const applicationsSnap = await get(ref(db, paths.applications(sid)));
  const applications = applicationsSnap.exists()
    ? applicationsSnap.val() as Record<string, Omit<Application, "id">>
    : {};
  await update(ref(db), buildTrainingClassRemovalUpdates(sid, classId, applications));
}

// ── 회차 ──────────────────────────────────────────────────────────────

export function subscribeSessions(
  sid: string,
  cb: (sessions: Session[]) => void,
  onError?: (e: Error) => void,
) {
  return onValue(
    ref(db, paths.sessions(sid)),
    (s) => cb(snapToList<Session>(s).sort((a, b) => a.date.localeCompare(b.date))),
    onError,
  );
}

export async function addSession(sid: string, sess: Omit<Session, "id">): Promise<void> {
  await update(ref(db, paths.session(sid, newId())), sess);
}

export async function updateSession(sid: string, sessId: string, partial: Partial<Omit<Session, "id">>): Promise<void> {
  await update(ref(db, paths.session(sid, sessId)), partial);
}

/** 시작·종료일만 최소 경로로 갱신한다. 종료일을 비우면 기존 값을 실제로 제거한다. */
export async function updateSessionDates(
  sid: string,
  sessId: string,
  date: string,
  endDate?: string,
): Promise<void> {
  await update(ref(db, paths.session(sid, sessId)), { date, endDate: endDate ?? null });
}

/** 유형 변경 — 라벨을 비우려면 null을 써야 하므로 별도 함수로 둔다(sessionKind가 값을 만든다). */
export async function updateSessionKind(sid: string, sessId: string, value: SessionValue): Promise<void> {
  await update(ref(db, paths.session(sid, sessId)), { type: value.type, label: value.label });
}

export async function removeSession(sid: string, sessId: string): Promise<void> {
  await remove(ref(db, paths.session(sid, sessId)));
}

// ── 신청 ──────────────────────────────────────────────────────────────

// appKey 규칙은 순수 모듈(applicant.ts)이 원천이다. 여기서는 재수출만 한다.
export { isStaffAppKey, describeApplicant, STAFF_BU } from "./applicant";
export { makeAppKey };

export function subscribeApplications(
  sid: string,
  cb: (apps: Application[]) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.applications(sid)), (s) => cb(snapToList<Application>(s)), onError);
}

export async function upsertApplication(
  sid: string,
  app: Omit<Application, "id" | "createdAt"> & { createdAt?: string },
  priv?: ApplicationPrivate,
): Promise<void> {
  const appKey = makeAppKey(app.bu, app.studentId);
  await update(ref(db, paths.application(sid, appKey)), {
    ...app,
    createdAt: app.createdAt ?? nowISO(),
  });
  // 빈 값도 반드시 써야 한다 — 건너뛰면 "연락처 지우기"가 저장되지 않고 옛 값이 남는다.
  if (priv) {
    await update(ref(db, paths.applicationPrivate(sid, appKey)), buildApplicationPrivateUpdates(priv));
  }
}

export async function updateApplication(
  sid: string,
  appKey: string,
  partial: Partial<Omit<Application, "id">>,
): Promise<void> {
  await update(ref(db, paths.application(sid, appKey)), partial);
}

export async function removeApplication(sid: string, appKey: string): Promise<void> {
  await remove(ref(db, paths.application(sid, appKey)));
  await remove(ref(db, paths.applicationPrivate(sid, appKey)));
}

export async function getApplicationPrivate(sid: string, appKey: string): Promise<ApplicationPrivate | null> {
  const snap = await get(ref(db, paths.applicationPrivate(sid, appKey)));
  return snap.val();
}

/** 🔒 연락처·지원동기 전체 맵 — 접수 화면의 연락처 표시용.
 *  semestersPrivate는 행정 계열(admins/retreatAdmins)만 읽을 수 있다(Rules).
 *  조회 전용 역할에서는 호출하지 않는다. */
export function subscribeApplicationsPrivate(
  sid: string,
  cb: (map: Record<string, ApplicationPrivate>) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.applicationsPrivate(sid)), (s) => cb(s.val() ?? {}), onError);
}

// ── 출석 ──────────────────────────────────────────────────────────────
// 사역팀(team)과 훈련(training)은 별도 원장이다. 기존 team 기록은 그대로 보존한다.
// 멱등 명시 상태 기록 — 토글 아님 (같은 상태를 다시 눌러도 동일 결과).

export function subscribeSessionAttendance(
  sid: string,
  scope: SemesterAttendanceScope,
  sessId: string,
  cb: (att: SessionAttendance) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.attendanceSession(sid, scope, sessId)), (s) => cb(s.val() ?? {}), onError);
}

export function subscribeAllAttendance(
  sid: string,
  scope: SemesterAttendanceScope,
  cb: (bySession: Record<string, SessionAttendance>) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.attendanceByScope(sid, scope)), (s) => cb(s.val() ?? {}), onError);
}

export async function setAttendance(
  sid: string,
  scope: SemesterAttendanceScope,
  sessId: string,
  appKey: string,
  status: AttendanceStatus,
  byUid?: string,
  activityContext?: { subjectName?: string; date?: string },
): Promise<void> {
  await update(ref(db, paths.attendanceEntry(sid, scope, sessId, appKey)), {
    s: status,
    by: byUid ?? null,
    at: nowISO(),
  }, activityContext);
}

export async function clearAttendance(
  sid: string,
  scope: SemesterAttendanceScope,
  sessId: string,
  appKey: string,
  activityContext?: { subjectName?: string; date?: string },
): Promise<void> {
  await remove(ref(db, paths.attendanceEntry(sid, scope, sessId, appKey)), activityContext);
}

// ── 수료 체크리스트 ────────────────────────────────────────────────────

export function subscribeCompletion(
  sid: string,
  cb: (map: Record<string, CompletionEntry>) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.completion(sid)), (s) => cb(s.val() ?? {}), onError);
}

export async function updateCompletionEntry(
  sid: string,
  appKey: string,
  partial: CompletionEntry,
): Promise<void> {
  await update(ref(db, paths.completionEntry(sid, appKey)), partial);
}

// ── 커리큘럼 ──────────────────────────────────────────────────────────

export function subscribeCurriculum(
  sid: string,
  teamId: string,
  cb: (map: Record<string, CurriculumEntry>) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.curriculum(sid, teamId)), (s) => cb(s.val() ?? {}), onError);
}

export async function updateCurriculumEntry(
  sid: string,
  teamId: string,
  sessId: string,
  entry: CurriculumEntry,
): Promise<void> {
  await update(ref(db, paths.curriculumEntry(sid, teamId, sessId)), entry);
}

// ── 아카이브 링크 ──────────────────────────────────────────────────────

export function subscribeArchiveLinks(
  sid: string,
  cb: (links: ArchiveLink[]) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.archiveLinks(sid)), (s) => cb(snapToList<ArchiveLink>(s)), onError);
}

export async function addArchiveLink(sid: string, link: Omit<ArchiveLink, "id">): Promise<void> {
  await update(ref(db, paths.archiveLink(sid, newId())), link);
}

export async function removeArchiveLink(sid: string, linkId: string): Promise<void> {
  await remove(ref(db, paths.archiveLink(sid, linkId)));
}

export async function markArchiveLinkDeleting(sid: string, linkId: string): Promise<boolean> {
  const result = await auditedRunTransaction(ref(db, paths.archiveLink(sid, linkId)), (current) =>
    current ? { ...current, deletionPending: true } : current);
  return result.committed && result.snapshot.exists();
}

// ── 학생 원장 조회 (classes — 학생 출석부 앱 소유) ──
// 읽기 전용. 쓰기 함수 추가 금지.

export function subscribeClassesByYear(
  year: string,
  cb: (classes: ClassInfo[]) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.classesByYear(year)), (snap) => {
    if (!snap.exists()) return cb([]);
    cb(Object.entries(snap.val() as Record<string, Omit<ClassInfo, "classKey">>).map(
      ([classKey, data]) => ({ classKey, teacher: data.teacher, students: data.students ?? {} }),
    ));
  }, onError);
}

// ── 읽기 전용: 공식스탭 명단 (teacherStaff — 학생 출석 앱 소유. 쓰기 함수 추가 금지) ──

export async function getStaffByYear(year: string): Promise<StaffPerson[]> {
  const snap = await get(ref(db, paths.teacherStaffByYear(year)));
  if (!snap.exists()) return [];
  return Object.entries(snap.val() as Record<string, { name?: string; title?: string; phone?: string; personId?: string }>)
    .filter(([, value]) => value?.name?.trim())
    .map(([staffId, value]) => ({
      staffId,
      ...(value.personId?.trim() ? { personId: value.personId.trim() } : {}),
      name: value.name!.trim(),
      ...(value.title?.trim() ? { title: value.title.trim() } : {}),
      ...(value.phone?.trim() ? { phone: value.phone.trim() } : {}),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

export function subscribeStaffByYear(
  year: string,
  cb: (staff: StaffPerson[]) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.teacherStaffByYear(year)), (snap) => {
    if (!snap.exists()) return cb([]);
    cb(Object.entries(snap.val() as Record<string, { name?: string; title?: string; phone?: string; personId?: string }>)
      .filter(([, value]) => value?.name?.trim())
      .map(([staffId, value]) => ({
        staffId,
        ...(value.personId?.trim() ? { personId: value.personId.trim() } : {}),
        name: value.name!.trim(),
        ...(value.title?.trim() ? { title: value.title.trim() } : {}),
        ...(value.phone?.trim() ? { phone: value.phone.trim() } : {}),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko")));
  }, onError);
}

// ── 새친구 ────────────────────────────────────────────────────────────
// 지난 기록 읽기 전용(2026-12-30). 접수·고치기·등록은 우리틴즈 출석부에서만 한다 — 여기 쓰면 그쪽으로 넘어가지 않는다.

export function subscribeNewFriends(
  sid: string,
  cb: (friends: NewFriend[]) => void,
  onError?: (e: Error) => void,
) {
  return onValue(
    ref(db, paths.newFriends(sid)),
    (s) => cb(snapToList<NewFriend>(s).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
    onError,
  );
}

export function subscribeNewFriendsPrivate(
  sid: string,
  cb: (values: Record<string, NewFriendPrivate>) => void,
  onError?: (e: Error) => void,
) {
  return onValue(ref(db, paths.newFriendsPrivate(sid)), (s) => cb(s.val() ?? {}), onError);
}
