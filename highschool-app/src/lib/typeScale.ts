// 우리틴즈 화면 위계(type-roles.css)를 켜는 경로 — 이 목록이 단일 원천이다.
// 화면을 확인한 묶음부터 차례로 켠다. 문제가 생기면 그 줄만 지우면 옛 모습으로 돌아간다.

/** 첫 칸이 이 값인 경로와 그 아래 전부 */
export const ROLE_SCALE_SECTIONS: readonly string[] = [
  "teams",
  "sunday-ministry",
  // 3단계: 학기·신앙훈련·운영센터·자료
  "semester",
  "semesters",
  "semester-admin",
  "training",
  "operations",
  "library",
  "ministry-guide",
  "suggestions",
  "help",
  // 4단계: 수련회 선택·행정(현장·프로그램·신청서는 아래 예외)
  "events",
  "retreat",
];

/** 위 묶음 안에서 아직 확인하지 않은 화면: 이가드 현장·프로그램 준비·수련회 신청서 */
export const ROLE_SCALE_EXCEPT = /^\/(?:events|retreat)\/[^/]+\/(?:field|programs)(?:\/|$)|^\/retreat\/apply(?:\/|$)/;

/** 이 주소 하나만 */
export const ROLE_SCALE_EXACT: readonly string[] = ["/"];

export function usesRoleScale(pathname: string): boolean {
  if (ROLE_SCALE_EXACT.includes(pathname)) return true;
  if (ROLE_SCALE_EXCEPT.test(pathname)) return false;
  return ROLE_SCALE_SECTIONS.includes(pathname.split("/")[1] ?? "");
}

export function applyTypeScale(root: HTMLElement, pathname: string): void {
  if (usesRoleScale(pathname)) root.dataset.typeScale = "roles";
  else delete root.dataset.typeScale;
}

/** 첫 그림 전에 실행할 인라인 스크립트. 정적 목록만 들어가고 사용자 입력은 없다. */
export const TYPE_SCALE_BOOT_SCRIPT = `(function(){var p=location.pathname;if(${JSON.stringify(ROLE_SCALE_EXACT)}.indexOf(p)>=0||(!${ROLE_SCALE_EXCEPT}.test(p)&&${JSON.stringify(ROLE_SCALE_SECTIONS)}.indexOf(p.split("/")[1]||"")>=0))document.documentElement.dataset.typeScale="roles";})();`;
