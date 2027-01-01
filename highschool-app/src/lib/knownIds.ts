/**
 * 지난번에 서버가 알려 준 번호(ID)만 이 기기에 적어 둔다. 다음에 열 때 번호를 묻는 왕복을 기다리지 않고 내용을 먼저 읽기 위해서다.
 * - 적는 것은 번호뿐이다. 이름·연락처·명단 같은 내용은 적지 않고, 내용은 매번 서버 규칙을 통과해 읽는다.
 * - 오래됐을 수 있으므로 서버 답이 오면 바로잡는다. 저장 허용 같은 최종 판정에는 쓰지 않는다.
 * - 계정마다 따로 두고, 로그아웃하거나 다른 계정이 쓰면 지운다.
 */
type KnownKind = "account" | "retreats" | "semesters" | "praise";

const PREFIX = "woori-high-known:";
const MAX_IDS = 200;
const validId = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 160 && !/[.#$[\]/\u0000-\u001f\u007f]/.test(id);

function read(kind: KnownKind): { uid: string; ids: string[] } | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PREFIX + kind) ?? "null");
    const { uid, ids } = (value ?? {}) as { uid?: unknown; ids?: unknown };
    return validId(uid) && Array.isArray(ids) && ids.length <= MAX_IDS && ids.every(validId) ? { uid, ids } : null;
  } catch { return null; } // 저장소가 막혔거나 망가진 기록이면 처음 여는 것처럼 동작한다.
}

export function readKnownIds(kind: KnownKind, uid: string | undefined): string[] {
  const known = uid ? read(kind) : null;
  return known && known.uid === uid ? known.ids : [];
}

export function writeKnownIds(kind: KnownKind, uid: string, ids: string[]): void {
  try { localStorage.setItem(PREFIX + kind, JSON.stringify({ uid, ids })); } catch { /* 다음에 처음부터 묻는다. */ }
}

/** 지난번에 이 기기에서 확인된 계정. 로그인 확인과 권한 읽기를 함께 시작할 때만 쓰고, 확인된 계정과 다르면 버린다. */
export function readKnownAccount(): string | undefined {
  return read("account")?.uid;
}

export function forgetKnownIds(): void {
  try {
    Object.keys(localStorage).filter((key) => key.startsWith(PREFIX)).forEach((key) => localStorage.removeItem(key));
  } catch { /* 저장소가 막혀 있으면 적어 둔 것도 없다. */ }
}
