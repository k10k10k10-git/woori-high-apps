import { describe, expect, it } from "vitest";
import { desiredStateFor, planRoleAssignment, rolesAfterChange, type MemberPresence } from "./roleAssign";
import type { MinistryRoles, RetreatRole, SemesterRole } from "./accessPolicy";

const nobody: MemberPresence = { mainAdmin: false, hasRetreatAdmin: false, hasIguardMember: false };

function roles(semester: SemesterRole, retreat: RetreatRole): MinistryRoles {
  return { semester, retreat };
}

describe("desiredStateFor — 두 축 역할이 어느 노드로 저장되는가", () => {
  it("어느 쪽이든 통합관리자면 admins만 쓴다", () => {
    expect(desiredStateFor(roles("superAdmin", "superAdmin")))
      .toEqual({ mainAdmin: true, retreatAdmin: null, iguard: null });
  });

  it("학기 편집이 필요한 역할은 retreatAdmins에 들어간다 (semesters 쓰기 = admins·retreatAdmins)", () => {
    for (const role of ["pastor", "leader", "adminTeam", "barnabas"] as const) {
      expect(desiredStateFor(roles(role, "fieldStaff")).retreatAdmin).not.toBeNull();
    }
  });

  it("사역팀 4개는 iguardMembers면 충분하다 (학기 조회만)", () => {
    for (const role of ["worship", "praise", "media", "design"] as const) {
      expect(desiredStateFor(roles(role, "fieldStaff")))
        .toEqual({ mainAdmin: false, retreatAdmin: null, iguard: "staff" });
    }
  });

  it("두 축 중 높은 행정 계열이 레거시 role 값이 된다", () => {
    expect(desiredStateFor(roles("praise", "adminTeam")).retreatAdmin).toBe("adminTeam");
    expect(desiredStateFor(roles("leader", "adminTeam")).retreatAdmin).toBe("leader");
    expect(desiredStateFor(roles("barnabas", "pastor")).retreatAdmin).toBe("pastor");
    expect(desiredStateFor(roles("barnabas", "fieldStaff")).retreatAdmin).toBe("adminTeam");
  });

  it("이가드팀만 iguardRoles=team, 나머지 현장 계열은 staff다", () => {
    expect(desiredStateFor(roles("none", "iguardTeam")).iguard).toBe("team");
    expect(desiredStateFor(roles("none", "fieldStaff")).iguard).toBe("staff");
    expect(desiredStateFor(roles("staff", "none")).iguard).toBe("staff");
  });

  it("양쪽 다 없으면 어떤 노드에도 넣지 않는다", () => {
    expect(desiredStateFor(roles("none", "none")))
      .toEqual({ mainAdmin: false, retreatAdmin: null, iguard: null });
  });
});

describe("planRoleAssignment", () => {
  it("신규 사용자에게 행정팀을 주면 retreatAdmins만 쓴다", () => {
    const target = roles("adminTeam", "adminTeam");
    expect(planRoleAssignment(target, nobody)).toEqual([
      { kind: "setRetreatAdmin", role: "adminTeam", roles: target },
    ]);
  });

  it("두 축 역할이 함께 저장된다", () => {
    const target = roles("leader", "adminTeam");
    const steps = planRoleAssignment(target, nobody);
    expect(steps).toEqual([{ kind: "setRetreatAdmin", role: "leader", roles: target }]);
  });

  it("이미 같은 두 축 역할이면 아무것도 쓰지 않는다", () => {
    const current = roles("pastor", "pastor");
    expect(planRoleAssignment(current, {
      ...nobody, hasRetreatAdmin: true, retreatAdminRole: "pastor", roles: current,
    })).toEqual([]);
    expect(planRoleAssignment(roles("none", "none"), nobody)).toEqual([]);
  });

  it("같은 버킷이어도 축 하나만 바뀌면 다시 기록한다", () => {
    const current = roles("leader", "leader");
    const target = roles("leader", "adminTeam");
    expect(planRoleAssignment(target, {
      ...nobody, hasRetreatAdmin: true, retreatAdminRole: "leader", roles: current,
    })).toEqual([{ kind: "setRetreatAdmin", role: "leader", roles: target }]);
  });

  it("행정 계열 → 현장 계열은 이가드를 먼저 부여하고 행정을 해제한다", () => {
    const target = roles("none", "iguardTeam");
    expect(planRoleAssignment(target, { ...nobody, hasRetreatAdmin: true, retreatAdminRole: "adminTeam" }))
      .toEqual([
        { kind: "setIguardMember", role: "team", roles: target },
        { kind: "removeRetreatAdmin" },
      ]);
  });

  it("현장 스탭 → 이가드팀은 iguardRoles만 바꾼다", () => {
    const target = roles("none", "iguardTeam");
    expect(planRoleAssignment(target, { ...nobody, hasIguardMember: true, iguardRole: "staff" }))
      .toEqual([{ kind: "setIguardMember", role: "team", roles: target }]);
  });

  it("통합관리자로 올려도 이름이 든 기존 기록은 지우지 않는다", () => {
    for (const present of [
      { ...nobody, hasRetreatAdmin: true },
      { ...nobody, hasIguardMember: true },
      { ...nobody, hasRetreatAdmin: true, hasIguardMember: true },
    ]) {
      expect(planRoleAssignment(roles("superAdmin", "superAdmin"), present))
        .toEqual([{ kind: "setMainAdmin", enabled: true }]);
    }
  });

  it("기록이 없던 사람을 바로 통합관리자로 승인하면 권한 없는 이름 기록을 함께 만든다", () => {
    expect(planRoleAssignment(roles("superAdmin", "superAdmin"), nobody)).toEqual([
      { kind: "setIguardMember", role: "staff", roles: roles("none", "none") },
      { kind: "setMainAdmin", enabled: true },
    ]);
  });

  it("기록이 남은 통합관리자를 내리면 새 역할을 저장하고 통합관리자를 해제한다", () => {
    const current = roles("superAdmin", "superAdmin");
    const admin = roles("adminTeam", "adminTeam");
    expect(planRoleAssignment(admin, { ...nobody, mainAdmin: true, hasRetreatAdmin: true, retreatAdminRole: "adminTeam", roles: current }))
      .toEqual([{ kind: "setRetreatAdmin", role: "adminTeam", roles: admin }, { kind: "setMainAdmin", enabled: false }]);
    const field = roles("none", "fieldStaff");
    expect(planRoleAssignment(field, { ...nobody, mainAdmin: true, hasRetreatAdmin: true, roles: current }))
      .toEqual([
        { kind: "setIguardMember", role: "staff", roles: field },
        { kind: "setMainAdmin", enabled: false },
        { kind: "removeRetreatAdmin" },
      ]);
  });

  it("통합관리자 → 행정팀 강등은 부여를 먼저, admins 해제를 나중에 한다", () => {
    const target = roles("adminTeam", "adminTeam");
    expect(planRoleAssignment(target, { ...nobody, mainAdmin: true }))
      .toEqual([
        { kind: "setRetreatAdmin", role: "adminTeam", roles: target },
        { kind: "setMainAdmin", enabled: false },
      ]);
  });

  it("권한 해제는 존재하는 노드만 지운다", () => {
    expect(planRoleAssignment(roles("none", "none"), { mainAdmin: true, hasRetreatAdmin: true, hasIguardMember: true }))
      .toEqual([
        { kind: "setMainAdmin", enabled: false },
        { kind: "removeRetreatAdmin" },
        { kind: "removeIguardMember" },
      ]);
  });

  it("찬양팀 + 현장 스탭(대다수 조합)은 iguardMembers에만 들어간다", () => {
    const target = roles("praise", "fieldStaff");
    expect(planRoleAssignment(target, nobody))
      .toEqual([{ kind: "setIguardMember", role: "staff", roles: target }]);
  });
});

describe("rolesAfterChange — 통합관리자는 두 축이 함께 움직인다", () => {
  const top = roles("superAdmin", "superAdmin");

  it("한 축만 낮춰도 통합관리자가 해제된다", () => {
    expect(rolesAfterChange(top, { semester: "adminTeam" })).toEqual(roles("adminTeam", "adminTeam"));
    expect(rolesAfterChange(top, { retreat: "pastor" })).toEqual(roles("pastor", "pastor"));
    for (const next of [rolesAfterChange(top, { semester: "praise" }), rolesAfterChange(top, { retreat: "iguardTeam" })]) {
      expect(desiredStateFor(next).mainAdmin).toBe(false);
    }
  });

  it("다른 축에 같은 역할이 없으면 권한 없음으로 둔다", () => {
    expect(rolesAfterChange(top, { semester: "praise" })).toEqual(roles("praise", "none"));
    expect(rolesAfterChange(top, { retreat: "iguardTeam" })).toEqual(roles("none", "iguardTeam"));
  });

  it("한 축을 통합관리자로 올리면 두 축이 함께 올라간다", () => {
    expect(rolesAfterChange(roles("adminTeam", "fieldStaff"), { semester: "superAdmin" })).toEqual(top);
  });

  it("통합관리자가 아니면 고른 축만 바뀐다", () => {
    expect(rolesAfterChange(roles("leader", "leader"), { retreat: "adminTeam" })).toEqual(roles("leader", "adminTeam"));
  });
});
