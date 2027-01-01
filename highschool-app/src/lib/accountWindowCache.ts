import { auth, onAuthStateChanged } from "./supabaseAuth";

type Store = { uid: string; entries: Map<string, unknown> };

const watched = new Set<string>();

/**
 * 로그인한 사람의 것만 담는 브라우저 탭 메모리 보관함. 계정이 바뀌면 새 보관함을 주고,
 * 로그아웃하면 바로 버린다 — 수련회 ID로만 나누면 앞사람이 보던 명단이 다음 사람의 첫 화면에 쓰인다.
 *
 * 운영 데이터를 서버 전역에 두면 요청자 사이에 섞일 수 있어 브라우저에만 둔다. PC 고정 보기의
 * iframe 문서가 바뀌어도 유지되도록 같은 출처의 최상위 window를 저장소로 쓴다.
 */
export function accountWindowCache<T>(key: string): Map<string, T> | null {
  if (typeof window === "undefined") return null;
  const store = (window.top ?? window) as unknown as Record<string, Store | undefined>;
  if (!watched.has(key)) {
    watched.add(key);
    onAuthStateChanged(auth, (user) => {
      if (store[key] && store[key]?.uid !== user?.uid) delete store[key];
    });
  }
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  if (store[key]?.uid !== uid) store[key] = { uid, entries: new Map() };
  return store[key]!.entries as Map<string, T>;
}
