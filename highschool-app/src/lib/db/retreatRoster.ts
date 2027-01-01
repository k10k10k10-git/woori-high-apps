import { onValue, ref } from "@/lib/rtdb";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "@/lib/supabaseAuth";
import { rosterStudentsFromClasses } from "@/lib/rosterStudents";
import type { Student } from "@/lib/types";

export type RetreatRosterSnapshot = {
  year: number;
  students: Record<string, Student>;
  /** teachers는 공동 담임이 있는 반에만 온다. teacher는 지금처럼 대표 담임 한 명이다. */
  classes: Record<string, { teacher?: string; teachers?: string[]; students?: Record<string, Student> }>;
  /** 공동 담임을 읽지 못해 대표 담임만 담겼다. */
  homeroomsUnavailable?: true;
};

type Listener = { callback: (roster: RetreatRosterSnapshot) => void; onError?: (error: Error) => void };

const FIELDS = ["participants", "groups", "rooms", "cellColors", "partialAttendances"];
const CHANGE_DELAY = 150;
const POLL_INTERVAL = 60_000;
const REQUEST_LIMIT = 30_000;
const IDLE_LIMIT = 30_000;
const LOAD_FAILED = "수련회 명단을 불러오지 못했습니다.";

const stores = new Map<string, ReturnType<typeof createStore>>();
const storeKey = (uid: string, retreatId: string, year: number) => JSON.stringify([uid, retreatId, year]);

/** 명단 요청 자체의 실패. denied면 이 계정이 그 명단을 더는 볼 수 없다는 뜻이라 가진 명단도 버린다. */
class RosterRequestError extends Error {
  constructor(message: string, readonly denied = false) { super(message); }
}

async function requestRoster(uid: string, retreatId: string, year: number, signal?: AbortSignal): Promise<{ roster: RetreatRosterSnapshot; full: boolean }> {
  const user = auth.currentUser;
  if (user?.uid !== uid) throw new RosterRequestError("로그인 계정이 바뀌었습니다.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid) throw new RosterRequestError("로그인 계정이 바뀌었습니다.");
  // students=classes: 전체 명단 역할은 classes만 받고 students는 여기서 만든다. 모르는 서버는 둘 다 보낸다.
  const response = await fetch(`/api/retreat-students?retreatId=${encodeURIComponent(retreatId)}&students=classes`, {
    cache: "no-store", signal, headers: { Authorization: `Bearer ${token}` },
  });
  const body = await response.json().catch(() => null);
  if (auth.currentUser?.uid !== uid) throw new RosterRequestError("로그인 계정이 바뀌었습니다.");
  if (!response.ok) {
    throw new RosterRequestError(typeof body?.error === "string" ? body.error : LOAD_FAILED, response.status === 401 || response.status === 403);
  }
  // 수련회 역할이 없어진 계정에는 서버가 403이 아니라 연도 없는 빈 명단을 준다.
  if (body?.year !== year) throw new RosterRequestError("수련회 연도가 바뀌었습니다. 새로고침해 주세요.", true);
  const classes = body.classes ?? {};
  return {
    // 전체 명단 역할에게만 이렇게 온다. 그 명단은 아래 노드들과 상관없이 정해진다.
    full: body.studentsInClasses === true,
    roster: {
      year, classes,
      students: body.studentsInClasses === true ? rosterStudentsFromClasses(classes).students : body.students ?? {},
      ...(body.homeroomsUnavailable === true ? { homeroomsUnavailable: true as const } : {}),
    },
  };
}

/** 같은 계정·수련회·연도를 보는 화면들이 요청 하나, 노드 구독 한 벌, 타이머 하나를 함께 쓴다. */
function createStore(uid: string, retreatId: string, year: number) {
  const key = storeKey(uid, retreatId, year);
  const listeners = new Set<Listener>();
  const nodes = new Map<string, () => void>();
  const failedNodes = new Set<string>();
  const seen = new Set<string>();
  /** 명단이 행사 노드로 골라진 것인지(partial). 첫 답이 오기 전에는 모른다. */
  let scope: "full" | "partial" | undefined;
  let value: RetreatRosterSnapshot | undefined;
  let controller: AbortController | undefined;
  let disposed = false, started = false;
  /** 마지막 요청을 보낸 뒤 새로 읽을 까닭이 생겼다. 보는 화면이 없거나 탭이 숨어 있으면 이 표시만 남긴다. */
  let dirty = false;
  let again = false;
  let changeTimer: ReturnType<typeof setTimeout> | undefined;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const active = () => !disposed && auth.currentUser?.uid === uid;
  const wanted = () => active() && listeners.size > 0 && document.visibilityState !== "hidden";
  const deliver = (listener: Listener) => {
    if (!value || !active() || !listeners.has(listener)) return;
    try {
      listener.callback(value);
    } catch (reason) {
      listener.onError?.(reason instanceof Error ? reason : new Error(LOAD_FAILED));
    }
  };
  const fail = (error: Error) => {
    if (!active()) return;
    if (error instanceof RosterRequestError) {
      dirty = true;
      if (error.denied) value = undefined;
    }
    [...listeners].forEach((listener) => { if (listeners.has(listener)) listener.onError?.(error); });
  };

  const refresh = async () => {
    if (!active()) return;
    // 보낸 요청은 취소하지 않는다. 그 사이 바뀐 것은 끝난 뒤 한 번 더 읽어 담는다.
    if (controller) { again = true; return; }
    const current = controller = new AbortController();
    dirty = false;
    clearTimeout(changeTimer);
    changeTimer = undefined;
    clearTimeout(pollTimer);
    pollTimer = setTimeout(() => { dirty = true; catchUp(); }, POLL_INTERVAL);
    const limit = setTimeout(() => current.abort(), REQUEST_LIMIT);
    const aborted = new Promise<never>((_, reject) => {
      current.signal.addEventListener("abort", () => reject(new RosterRequestError(LOAD_FAILED)), { once: true });
    });
    try {
      const next = await Promise.race([requestRoster(uid, retreatId, year, current.signal), aborted]);
      if (!active()) return;
      value = next.roster;
      const firstAnswer = !scope;
      scope = next.full ? "full" : "partial";
      // 첫 요청은 노드 첫 값을 기다리지 않고 보냈다. 노드로 고르는 명단이면 첫 값이 그 답에 담겼는지 알 수 없어 한 번 더 읽는다.
      if (firstAnswer && scope === "partial" && seen.size) noticeChange();
      [...listeners].forEach(deliver);
    } catch (reason) {
      fail(reason instanceof RosterRequestError ? reason : new RosterRequestError(reason instanceof Error ? reason.message : LOAD_FAILED));
    } finally {
      clearTimeout(limit);
      controller = undefined;
      if (again) {
        again = false;
        dirty = true;
        catchUp();
      }
    }
  };
  /** 밀린 것이 있고 지금 보는 사람이 있으면 바로 읽는다. */
  const catchUp = () => { if (started && dirty && wanted()) void refresh(); };
  const noticeChange = () => {
    dirty = true;
    if (changeTimer || !wanted()) return;
    changeTimer = setTimeout(() => { changeTimer = undefined; catchUp(); }, CHANGE_DELAY);
  };

  const start = () => {
    if (started || !active()) return;
    started = true;
    // 숨은 탭에서 열어도 첫 명단은 받는다. 그새 화면이 닫혔으면 다시 열 때 읽는다.
    if (listeners.size) void refresh();
    else dirty = true;
  };
  const onNode = (field: string) => {
    if (!active()) return;
    const first = !seen.has(field);
    seen.add(field);
    // 노드의 첫 값은 변경이 아니다. 노드로 고르는 명단일 때만 다시 읽고, 아직 모르면 첫 답이 온 뒤 정한다.
    if (!first || scope === "partial") noticeChange();
  };
  const attach = (field: string) => {
    failedNodes.delete(field);
    nodes.get(field)?.();
    nodes.set(field, onValue(ref(db, `retreats/${retreatId}/${field}`), () => onNode(field), (error) => {
      if (!active()) return;
      failedNodes.add(field);
      fail(error);
      onNode(field);
    }));
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (stores.get(key) === store) stores.delete(key);
    value = undefined;
    listeners.clear();
    controller?.abort();
    [changeTimer, pollTimer, idleTimer].forEach(clearTimeout);
    document.removeEventListener("visibilitychange", catchUp);
    window.removeEventListener("online", catchUp);
    nodes.forEach((off) => off());
    offAuth();
  };
  const checkAccount = () => { if (auth.currentUser?.uid !== uid) dispose(); };

  const store = {
    fail,
    add(listener: Listener) {
      clearTimeout(idleTimer);
      listeners.add(listener);
      deliver(listener);
      // 거부된 구독은 스스로 되살아나지 않는다. 화면을 다시 열면 새로 붙인다.
      [...failedNodes].forEach(attach);
      start();
      catchUp();
    },
    remove(listener: Listener) {
      if (!listeners.delete(listener) || listeners.size || disposed) return;
      idleTimer = setTimeout(dispose, IDLE_LIMIT);
    },
  };
  const offAuth = onAuthStateChanged(auth, checkAccount, checkAccount);
  document.addEventListener("visibilitychange", catchUp);
  window.addEventListener("online", catchUp);
  FIELDS.forEach(attach);
  return store;
}

/**
 * 부를 때마다 서버에서 새로 읽는다. 저장·재매칭처럼 결과를 기록의 바탕으로 쓰는 곳은 이것을 쓴다.
 * 수련회 화면은 서버에서 현재 역할을 재검증하고 해당 행사에 필요한 명단만 받는다.
 */
export async function getRetreatRoster(retreatId: string, year: number): Promise<RetreatRosterSnapshot> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new RosterRequestError("로그인 후 다시 시도해 주세요.");
  try {
    return (await requestRoster(uid, retreatId, year)).roster;
  } catch (error) {
    if (error instanceof RosterRequestError && error.denied) stores.get(storeKey(uid, retreatId, year))?.fail(error);
    throw error;
  }
}

/** 화면에 보이기만 할 명단. 구독이 가진 값이나 진행 중인 요청을 그대로 쓰므로 최대 1분쯤 늦을 수 있다. */
export function getSharedRetreatRoster(retreatId: string, year: number): Promise<RetreatRosterSnapshot> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let off = () => {};
    const settle = (finish: () => void) => { settled = true; finish(); off(); };
    off = subscribeRetreatRoster(retreatId, year, (roster) => settle(() => resolve(roster)),
      // 노드 구독만 실패했으면 명단은 아직 올 수 있다.
      (error) => { if (error instanceof RosterRequestError) settle(() => reject(error)); });
    // 가진 값이 있으면 구독이 돌아오기 전에 이미 끝난다.
    if (settled) off();
  });
}

export function subscribeRetreatRoster(
  retreatId: string, year: number,
  callback: (roster: RetreatRosterSnapshot) => void,
  onError?: (error: Error) => void,
): () => void {
  const uid = auth.currentUser?.uid;
  if (!uid) { onError?.(new RosterRequestError("로그인 후 다시 시도해 주세요.")); return () => {}; }
  const key = storeKey(uid, retreatId, year);
  let store = stores.get(key);
  if (!store) { store = createStore(uid, retreatId, year); stores.set(key, store); }
  const current = store, listener = { callback, onError };
  current.add(listener);
  return () => current.remove(listener);
}
