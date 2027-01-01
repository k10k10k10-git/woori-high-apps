import { subscribeToAllRetreatPeriods, subscribeToRetreats } from "@/lib/db";
import { subscribeArchiveLinks, subscribeSemesters, subscribeTeams } from "@/features/semester/db";
import { termSubscriptions } from "@/features/semester/termSubscriptions";
import { activeTeamKeys, canAccessOperationsCenter, canBrowseEveryTeam, canViewSemesterOperations, type TeamMemberships } from "@/features/teams/teamModel";
import { canAccessArea, hasAnyMinistryRole, type MinistryRoles } from "./accessPolicy";

const RETRY_MS = 30_000;
const MAX_TRIES = 3;
const ignore = () => {};

/** 실패한 구독을 붙잡고 있으면 다음에 여는 화면이 지난 오류부터 보게 된다. 바로 놓고 잠시 뒤 몇 번만 다시 시도한다. */
function keepOpen(open: (onError: () => void) => () => void): () => void {
  let stop = ignore;
  let closed = false, tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    let failed = false;
    tries += 1;
    let off = ignore;
    const onError = () => {
      if (failed || closed) return;
      failed = true;
      off();
      if (tries < MAX_TRIES) timer = setTimeout(start, RETRY_MS);
    };
    off = open(onError);
    if (failed) off();
    stop = off;
  };
  start();
  return () => { closed = true; clearTimeout(timer); stop(); };
}

/**
 * 상단 메뉴의 첫 화면이 읽을 목록을 미리 구독해, 누른 순간 이미 가진 값으로 그리게 한다.
 * 값은 쓰지 않는다. 각 화면과 같은 권한을 통과한 자료만 읽고, 명단·연락처 같은 개인정보는 미리 읽지 않는다.
 */
export function warmTabSources(roles: MinistryRoles, memberships: TeamMemberships): () => void {
  const stops: Array<() => void> = [];
  const central = canAccessOperationsCenter(roles, memberships);
  const everyTeam = canBrowseEveryTeam(roles);

  if (canAccessArea("semester", roles) || canViewSemesterOperations(roles, memberships) || (hasAnyMinistryRole(roles) && activeTeamKeys(memberships).length > 0)) {
    stops.push(keepOpen((onError) => {
      const terms = termSubscriptions((id) => {
        const offs = [subscribeTeams(id, ignore, ignore)];
        if (central) offs.push(subscribeArchiveLinks(id, ignore, ignore));
        return () => offs.forEach((off) => off());
      });
      const sync = (ids: string[]) => terms.sync(ids.filter((id) => central || everyTeam || activeTeamKeys(memberships, id).length > 0));
      const off = subscribeSemesters((items) => sync(items.map(({ id }) => id)), onError, sync);
      return () => { off(); terms.stop(); };
    }));
  }
  if (canAccessArea("retreat-admin", roles)) {
    stops.push(keepOpen((onError) => {
      let key = "";
      let stopPeriods = ignore;
      const off = subscribeToRetreats((retreats) => {
        const ids = retreats.map(({ id }) => id);
        if (ids.join(",") === key) return;
        key = ids.join(",");
        stopPeriods();
        stopPeriods = subscribeToAllRetreatPeriods(ids, ignore, ignore);
      }, onError);
      return () => { off(); stopPeriods(); };
    }));
  }
  return () => stops.forEach((stop) => stop());
}
