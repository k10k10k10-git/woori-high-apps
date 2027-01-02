import { canWritePraiseAttendance, groupVersionForMeeting, praisePermissions } from "../permissions";
import type {
  PraiseActor,
  PraiseAttendanceSources,
  PraisePendingAttendanceReview,
  PraiseGroupVersion,
  PraiseStageVersion,
  PraiseState,
  PraiseView,
} from "../types";
import { stageInputRevision } from "./stageModel";
import { requireValue } from "./validation";

/** 권한별로 볼 수 있는 등단표. 편성 권한이 없으면 확정본만, 후보·예외·사유 없이 준다. */
export function visiblePraiseStages(versions: PraiseStageVersion[], stageEdit: boolean): PraiseStageVersion[] {
  return versions
    .filter((v) => stageEdit || v.kind === "CONFIRMED")
    .map((v) =>
      stageEdit
        ? v
        : {
            ...v,
            overrides: [],
            candidates: [],
            warnings: [],
            services: v.services.map((s) => ({
              ...s,
              assignments: s.assignments.map((a) => ({ ...a, reason: "" })),
            })),
          },
    )
    .sort(
      (a, b) =>
        b.worshipDate.localeCompare(a.worshipDate) || b.number - a.number,
    );
}

/** 조 담당자의 원본 출결 범위는 서버에서 제한한다. UI 필터는 보안 경계가 아니다. */
export function praiseView(state: PraiseState, actor: PraiseActor, sources?: PraiseAttendanceSources, pendingAttendance?: PraisePendingAttendanceReview[], attendanceMeetingId?: string): PraiseView {
  const permissions = praisePermissions(actor, state);
  requireValue(
    permissions.read,
    "찬양팀 조회 권한이 없습니다.",
    "forbidden",
    403,
  );
  const groupStaff = permissions.staffId;
  const allGroups = Object.values(state.groupVersions);
  const groups: PraiseGroupVersion[] = permissions.manage
    ? allGroups
    : allGroups
        .filter((v) => v.kind === "CONFIRMED")
        .map((v) => ({
          ...v,
          rules: [],
          warnings: [],
          groups: permissions.stageEdit
            ? v.groups
            : v.groups.filter(
                (g) => groupStaff && g.staffIds.includes(groupStaff),
              ),
        }))
        .filter((v) => v.groups.length > 0);
  const personIds = new Set(
    groups.flatMap((v) =>
      v.groups.flatMap((g) => [...g.studentIds, ...g.staffIds]),
    ),
  );
  if (groupStaff) personIds.add(groupStaff);
  const people = Object.values(state.people)
    .filter((p) => permissions.stageEdit || personIds.has(p.id))
    .map((p) =>
      permissions.manage
        ? p
        : { ...p, rosterLink: undefined, sourceId: undefined },
    );
  const attendance: PraiseView["attendance"] = {},
    availability: PraiseView["availability"] = {};
  for (const [meetingId, entries] of Object.entries(state.attendance)) {
    if (attendanceMeetingId !== undefined && attendanceMeetingId !== meetingId) continue;
    const meeting = state.meetings[meetingId];
    if (!meeting) continue;
    const rows = Object.entries(entries).filter(
      ([personId, entry]) =>
        permissions.manage ||
        (entry.groupVersionId !== "import-unresolved" &&
          Boolean(state.groupVersions[entry.groupVersionId]) &&
          canWritePraiseAttendance(
            actor,
            state,
            { ...meeting, groupVersionId: entry.groupVersionId },
            personId,
          )),
    );
    if (rows.length) attendance[meetingId] = Object.fromEntries(rows);
  }
  for (const [meetingId, entries] of Object.entries(state.availability)) {
    if (attendanceMeetingId !== undefined && attendanceMeetingId !== meetingId) continue;
    const rows = Object.entries(entries).filter(
      ([personId]) => permissions.stageEdit || personId === groupStaff,
    );
    if (rows.length) availability[meetingId] = Object.fromEntries(rows);
  }
  const stages = visiblePraiseStages(
    Object.values(state.stageVersions).filter((v) => attendanceMeetingId === undefined || v.meetingId === attendanceMeetingId),
    permissions.stageEdit,
  );
  return {
    ...(attendanceMeetingId === undefined ? {} : { scopeMeetingId: attendanceMeetingId }),
    meta: state.meta,
    permissions,
    people,
    meetings: Object.values(state.meetings).sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    ),
    groups: groups.sort((a, b) => b.number - a.number),
    attendance,
    ...(sources ? { attendanceSources: Object.fromEntries(Object.entries(sources).map(([meetingId, rows]) => [meetingId,
      Object.fromEntries(Object.entries(rows).filter(([personId]) => people.some(p => p.id === personId) &&
        (permissions.manage || Boolean(attendance[meetingId]?.[personId]))).map(([personId, source]) => [personId, { ...source,
          writable: source.writable && state.meta.status !== "archived" && state.meta.mode !== "shadow" &&
            (state.meta.mode === "live" || permissions.manage) && state.people[personId]?.active &&
            !state.meetings[meetingId]?.cancelled && Boolean(groupVersionForMeeting(state, state.meetings[meetingId])?.groups.some(g => g.studentIds.includes(personId))) &&
            canWritePraiseAttendance(actor, state, state.meetings[meetingId], personId),
        }]))
    ])) } : {}),
    ...(pendingAttendance && permissions.manage ? { pendingAttendance } : {}),
    availability,
    stages,
    access: permissions.manage ? Object.values(state.access) : [],
    guides: Object.values(state.guides).filter(
      (g) => (attendanceMeetingId === undefined || g.meetingId === attendanceMeetingId) && (permissions.manage || g.published),
    ),
    policy: permissions.manage
      ? state.policy
      : permissions.stageEdit
        ? { ...state.policy, rules: [] }
        : null,
    audit: Object.values(state.audit)
      .filter(
        (e) =>
          permissions.manage || (!e.historical && e.actor.uid === actor.uid),
      )
      .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
      .slice(0, 100),
    imports: attendanceMeetingId === undefined && permissions.manage ? Object.values(state.imports) : [],
    inputRevisions: permissions.stageEdit
      ? Object.fromEntries(
          Object.values(state.meetings).filter((m) => attendanceMeetingId === undefined || m.id === attendanceMeetingId).map((m) => [
            m.id,
            stageInputRevision(state, m),
          ]),
        )
      : {},
  };
}
