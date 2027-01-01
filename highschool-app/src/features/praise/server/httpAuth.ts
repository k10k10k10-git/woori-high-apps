import "server-only";
import { resolveMinistryRoles } from "@/features/portal/accessPolicy";
import { mergeTeamMemberships } from "@/features/teams/teamModel";
import type { PraiseActor } from "../types";
import { getPraiseAdmin, PraiseRequestError, praiseUnavailable, type VerifiedAccount } from "./supabaseAdmin";

function unauthorized() {
  return new PraiseRequestError(401, "다시 로그인한 뒤 이용해 주세요.", "unauthorized");
}
function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

/** 1단계: 요청 토큰을 인증 서버에 확인한다. 아직 아무 권한도 뜻하지 않는다. */
export async function verifyPraiseRequest(request: Request): Promise<VerifiedAccount> {
  const authorization = request.headers.get("authorization");
  if (!authorization || authorization.length > 16384 || !/^Bearer [^\s,]+$/i.test(authorization)) throw unauthorized();
  const { auth } = getPraiseAdmin();
  let account: VerifiedAccount;
  try {
    // 인증 서버에 직접 물어 만료·로그아웃(세션 폐기)·삭제된 계정을 거절한다.
    account = await auth.verifyAccessToken(authorization.slice(7));
  } catch (error) {
    if (record(error)?.code === "invalid_token") throw unauthorized();
    throw praiseUnavailable("auth_unavailable");
  }
  const uid = account.uid;
  if (typeof uid !== "string" || !uid.length || uid.length > 128 || /[.#$\[\]/\u0000-\u001f\u007f]/.test(uid)) throw unauthorized();
  // 익명·정지 계정은 실제 승인 계정으로 취급하지 않는다.
  if (account.anonymous || account.disabled) throw unauthorized();
  return account;
}

/** 확인된 계정의 현재 역할 원장을 읽는다. 결과를 캐시하지 않는다. */
async function readAccountLedger(account: VerifiedAccount) {
  const { uid } = account;
  const { database } = getPraiseAdmin();
  let values: unknown[];
  try {
    values = await Promise.all(["admins", "retreatAdmins", "iguardMembers", "iguardRoles"]
      .map((bucket) => database.get(`${bucket}/${uid}`)));
  } catch {
    throw praiseUnavailable("roles_unavailable");
  }
  const [admin, retreatAdmin, iguardMember, iguardRole] = values;
  return { admin, retreatAdmin, iguardMember, iguardRole };
}

/**
 * database.rules.json `retreats/.read` 와 같은 판정: admins 가 true 이거나 retreatAdmins·iguardMembers 에 기록이 있다.
 * 규칙은 역할 값을 보지 않으므로 해석한 역할(hasAnyMinistryRole)로 바꾸면 "권한 없음" 기록 계정이 달라진다.
 */
export async function canAccountReadRetreats(account: VerifiedAccount): Promise<boolean> {
  const { admin, retreatAdmin, iguardMember } = await readAccountLedger(account);
  return admin === true || (retreatAdmin ?? null) !== null || (iguardMember ?? null) !== null;
}

/** 2단계: 확인된 계정의 현재 역할을 판정한다. */
export async function readPraiseActor(account: VerifiedAccount): Promise<PraiseActor> {
  const { uid } = account;
  const { admin, retreatAdmin, iguardMember, iguardRole } = await readAccountLedger(account);
  const roleSource = record(retreatAdmin) ?? record(iguardMember);
  const roles = resolveMinistryRoles({
    isMainAdmin: admin === true,
    hasRetreatAdmin: retreatAdmin !== null && retreatAdmin !== undefined,
    retreatAdminRole: record(retreatAdmin)?.role,
    hasIguardMember: iguardMember !== null && iguardMember !== undefined,
    iguardRole,
    semesterRole: roleSource?.semesterRole,
    retreatRole: roleSource?.retreatRole,
  });
  const name = typeof account.name === "string" && account.name.trim().length > 0 && account.name.length <= 80 && !/[\u0000-\u001f\u007f]/.test(account.name)
    ? account.name.trim() : undefined;
  return {
    uid,
    ...(name ? { name } : {}),
    roles,
    teamMemberships: mergeTeamMemberships(
      record(iguardMember)?.teamMemberships,
      record(retreatAdmin)?.teamMemberships,
    ),
  };
}

/**
 * 계정이 확인된 뒤 역할 판정과 자료 읽기를 함께 시작한다(왕복 한 번 절약).
 * 자료는 부르는 쪽이 역할을 판정하고 나서 기다려 쓴다. 거절된 요청의 자료는 응답에 담기지 않고 버려진다.
 */
export async function authenticateWithPending<T>(request: Request, read: () => Promise<T>): Promise<{ actor: PraiseActor; pending: Promise<T> }> {
  const account = await verifyPraiseRequest(request);
  const pending = read();
  pending.catch(() => {}); // 권한 오류가 먼저다. 통과한 요청은 pending 을 기다릴 때 실패를 그대로 받는다.
  return { actor: await readPraiseActor(account), pending };
}

/** 클라이언트 역할·UID를 받지 않고 인증 서버가 확인한 Supabase 접근 토큰과 현재 역할 원장을 사용한다. */
export async function authenticatePraiseRequest(request: Request): Promise<PraiseActor> {
  return readPraiseActor(await verifyPraiseRequest(request));
}
