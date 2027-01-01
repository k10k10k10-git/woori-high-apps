// 구독이 끝난 뒤 잠깐 남겨 둘 수 있는 경로를 정한다(repo.ts 의 held). 모르는 경로는 남기지 않는다.
import { joinPath, pathSegments, pathsOverlap, relativePath } from "./path";
import { isBranch, setChild, type Node } from "./tree";

/**
 * 남겨도 되는 최상위 노드: 통합 앱 구성원 모두가 함께 읽는 운영 자료뿐이다.
 * 학생·교사 명단과 출석(classes·attendance·teacher*), 계정·권한·대기 명단, 활동 로그, *Private 는 규칙이 좁게 여는
 * 개인정보라 넣지 않는다. 새 노드도 여기 적기 전에는 남지 않는다.
 */
const HOLDABLE_ROOTS = new Set(["retreats", "semesters", "prepMilestones", "events"]);

/** 허용한 노드 아래에서도 남기지 않는 자리("*" 는 아무 키). */
const NEVER_HELD = [
  "retreats/*/syncMeta", // 옛 시트 원본(주민번호가 섞였을 수 있음)
  "retreats/*/iguard/accessLock", // 입장 PIN 판정은 늘 새로 확인한다
  "semesters/*/newFriends",
  // 화면 값 전체를 통째로 저장하는 자리 — 옛 값에서 고치기 시작하면 그 사이 남이 고친 것을 되돌린다.
  "retreats/*/groups",
  "retreats/*/rooms",
  "retreats/*/autoAssignConfig",
  "retreats/*/roomAutoAssignConfig",
  "retreats/*/suppliesBudget",
  "retreats/*/medicinePresets",
].map(pathSegments);

/**
 * 이 이름의 칸은 어디에 있든 남기지 않는다: 비공개 노드, 사본(분리 전 연락처가 남아 있을 수 있다),
 * 공개 참가자·카풀에 남은 옛 연락처(phone·pPhone), 생년월일·주민번호·계좌·이메일·주소, 시트 원본 열(raw).
 */
const PRIVATE_KEY = /private|backup|phone|birth|idnumber|account|email|^addr|^raw$/i;

/** 이 노드가 바뀌면 누가 무엇을 읽을 수 있는지가 달라진다. */
const ROLE_ROOTS = ["admins", "attendanceAdmins", "userRoles", "teacherClasses", "retreatAdmins", "iguardMembers", "iguardRoles"];

function isNeverHeld(segments: string[]): boolean {
  return NEVER_HELD.some((pattern) => pattern.length <= segments.length && pattern.every((key, index) => key === "*" || key === segments[index]));
}

export function canHold(path: string): boolean {
  const segments = pathSegments(path);
  return segments.length > 0 && HOLDABLE_ROOTS.has(segments[0]) && !isNeverHeld(segments) && !segments.some((key) => PRIVATE_KEY.test(key));
}

/** 함께 딸려 온 민감한 하위 값을 떼어 낸다. removed 는 떼어 낸 경로(그 경로와 겹치는 구독에는 남긴 값을 쓰지 않는다). */
export function stripPrivate(path: string, node: Node): { node: Node; removed: string[] } {
  const removed: string[] = [];
  const visit = (current: Node, at: string) => {
    if (!isBranch(current)) return;
    for (const [key, value] of Object.entries(current)) {
      if (value === "") continue;
      const below = joinPath(at, key);
      if (PRIVATE_KEY.test(key) || isNeverHeld(pathSegments(below))) removed.push(below);
      else visit(value, below);
    }
  };
  visit(node, path);
  for (const below of removed) node = setChild(node, relativePath(path, below), null);
  return { node, removed };
}

export function changesRoles(path: string): boolean {
  return ROLE_ROOTS.some((root) => pathsOverlap(root, path));
}
