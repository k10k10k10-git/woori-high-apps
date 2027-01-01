/**
 * 역할 배정의 쓰기 계획 — 순수 함수.
 *
 * 두 축 역할(학기·방학)은 기존 세 노드의 조합으로 저장한다(Rules 변경 없음).
 *   통합관리자        : admins/{uid} = true  (+ 이름·이메일이 든 아래 기록 하나를 남긴다)
 *   행정 계열·바나바  : retreatAdmins/{uid} = { email, name, role, semesterRole, retreatRole }
 *   이가드·사역팀     : iguardMembers/{uid} + iguardRoles/{uid}
 *
 * 버킷은 **두 축의 합집합**으로 정해진다. 예를 들어 "학기=찬양팀 / 방학=행정팀"이면
 * 행정 쓰기가 필요하므로 retreatAdmins에 들어가고, 학기 화면 제한은 화면이 담당한다.
 *
 * "필요한 변경만" 계산해 부여 → 해제 순서로 내보낸다.
 * (해제를 먼저 하면 중간 상태에서 권한이 완전히 없어지는 순간이 생긴다.)
 */

import {
  isRetreatRole, isSemesterRole, NO_ROLES,
  type AdminSideRole, type MinistryRoles, type RetreatRole, type SemesterRole,
} from "./accessPolicy";

export type MemberPresence = {
  mainAdmin: boolean;
  /** retreatAdmins/{uid} 존재 시의 role (레거시는 undefined → 행정팀) */
  retreatAdminRole?: AdminSideRole | null;
  hasRetreatAdmin: boolean;
  hasIguardMember: boolean;
  iguardRole?: "team" | "staff" | null;
  /** 이미 저장된 두 축 역할 (없으면 레거시) */
  roles?: MinistryRoles;
};

export type RoleAssignStep =
  | { kind: "setMainAdmin"; enabled: boolean }
  | { kind: "setRetreatAdmin"; role: AdminSideRole; roles: MinistryRoles }
  | { kind: "removeRetreatAdmin" }
  | { kind: "setIguardMember"; role: "team" | "staff"; roles: MinistryRoles }
  | { kind: "removeIguardMember" };

/** 학기 역할 중 semesters 쓰기가 필요한 것 — 이들은 retreatAdmins 버킷이어야 한다. */
const SEMESTER_NEEDS_ADMIN: readonly SemesterRole[] = ["pastor", "leader", "adminTeam", "barnabas"];
/** 방학 역할 중 retreats 쓰기가 필요한 것 */
const RETREAT_NEEDS_ADMIN: readonly RetreatRole[] = ["pastor", "leader", "adminTeam"];

/** 레거시 단일 필드(role)에 남길 값 — 두 축에서 가장 높은 행정 계열. */
function adminSideRoleFor(roles: MinistryRoles): AdminSideRole {
  if (roles.semester === "pastor" || roles.retreat === "pastor") return "pastor";
  if (roles.semester === "leader" || roles.retreat === "leader") return "leader";
  return "adminTeam"; // 행정팀·바나바팀
}

type DesiredState = {
  mainAdmin: boolean;
  retreatAdmin: AdminSideRole | null;
  iguard: "team" | "staff" | null;
};

export function desiredStateFor(roles: MinistryRoles): DesiredState {
  if (roles.semester === "superAdmin" || roles.retreat === "superAdmin") {
    return { mainAdmin: true, retreatAdmin: null, iguard: null };
  }
  const needsAdmin = SEMESTER_NEEDS_ADMIN.includes(roles.semester) || RETREAT_NEEDS_ADMIN.includes(roles.retreat);
  if (needsAdmin) return { mainAdmin: false, retreatAdmin: adminSideRoleFor(roles), iguard: null };

  // 현장 계열만 필요한 경우 — 이가드팀은 기획까지, 나머지는 실행탭만
  const needsIguard = roles.retreat === "iguardTeam" || roles.retreat === "fieldStaff"
    || roles.semester !== "none";
  if (!needsIguard) return { mainAdmin: false, retreatAdmin: null, iguard: null };
  return { mainAdmin: false, retreatAdmin: null, iguard: roles.retreat === "iguardTeam" ? "team" : "staff" };
}

/**
 * 한 축을 바꿨을 때 저장할 두 축 역할.
 *
 * 통합관리자는 두 축이 함께 움직인다 — 한 축이라도 통합관리자면 admins 가 켜지기 때문이다.
 * 한 축만 낮춘 값을 그대로 계획에 넘기면 "여전히 통합관리자"라 아무것도 저장되지 않는다.
 * 내릴 때 다른 축은 같은 이름의 역할로, 없으면 권한 없음으로 둔다(더 높은 권한을 추측해 주지 않는다).
 */
export function rolesAfterChange(current: MinistryRoles, change: Partial<Pick<MinistryRoles, "semester" | "retreat">>): MinistryRoles {
  const next = { ...current, ...change };
  if (change.semester === "superAdmin" || change.retreat === "superAdmin") {
    return { ...next, semester: "superAdmin", retreat: "superAdmin" };
  }
  if (next.semester === "superAdmin") next.semester = isSemesterRole(next.retreat) ? next.retreat : "none";
  if (next.retreat === "superAdmin") next.retreat = isRetreatRole(next.semester) ? next.semester : "none";
  return next;
}

export function planRoleAssignment(target: MinistryRoles, present: MemberPresence): RoleAssignStep[] {
  const desired = desiredStateFor(target);
  const grants: RoleAssignStep[] = [];
  const revokes: RoleAssignStep[] = [];

  if (desired.mainAdmin && !present.mainAdmin) grants.push({ kind: "setMainAdmin", enabled: true });
  if (!desired.mainAdmin && present.mainAdmin) revokes.push({ kind: "setMainAdmin", enabled: false });

  // admins 에는 true 만 있어 이름·이메일을 담을 곳이 없다. 예전에는 승격할 때 하위 기록을 지워
  // 팀원 관리에서 "이름 미설정"이 됐다. 있던 기록은 그대로 두고, 없으면 권한 없는 기록 하나를 만든다.
  if (desired.mainAdmin) {
    if (!present.hasRetreatAdmin && !present.hasIguardMember) {
      grants.unshift({ kind: "setIguardMember", role: "staff", roles: NO_ROLES });
    }
    return grants;
  }

  const currentAdminRole = present.hasRetreatAdmin ? (present.retreatAdminRole ?? "adminTeam") : null;
  const rolesChanged = present.roles?.semester !== target.semester || present.roles?.retreat !== target.retreat;
  if (desired.retreatAdmin && (desired.retreatAdmin !== currentAdminRole || rolesChanged)) {
    grants.push({ kind: "setRetreatAdmin", role: desired.retreatAdmin, roles: target });
  }
  if (!desired.retreatAdmin && present.hasRetreatAdmin) revokes.push({ kind: "removeRetreatAdmin" });

  const currentIguard = present.hasIguardMember ? (present.iguardRole ?? "team") : null;
  if (desired.iguard && (desired.iguard !== currentIguard || rolesChanged)) {
    grants.push({ kind: "setIguardMember", role: desired.iguard, roles: target });
  }
  if (!desired.iguard && present.hasIguardMember) revokes.push({ kind: "removeIguardMember" });

  return [...grants, ...revokes];
}
