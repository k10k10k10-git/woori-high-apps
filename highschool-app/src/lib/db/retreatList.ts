import { onValue, ref } from "@/lib/rtdb";
import { compareKeys } from "@/lib/rtdb/ordering";
import { onAuthStateChanged } from "@/lib/supabaseAuth";
import { forgetKnownIds, readKnownIds, writeKnownIds } from "@/lib/knownIds";
import { auth, db } from "../firebase";
import { paths } from "../paths";
import type { Retreat } from "../types";

// 수련회 목록. `retreats` 뿌리에는 모든 수련회의 참가자·조·현장 자료가 들어 있어 절대 구독하지 않는다.
// ID는 /api/retreat-ids, 내용은 목록에 쓰는 칸만 구독한다(학기 목록 semesterList.ts와 같은 방식).

export const RETREAT_SUMMARY_FIELDS = ["name", "year", "sheetId", "sheetGid", "createdAt", "groupCount", "startDate", "endDate"] as const;

export function toRetreatSummary(id: string, value: Partial<Retreat>): Retreat {
  return {
    id,
    name: String(value.name ?? ""),
    year: Number(value.year) || 0,
    sheetId: String(value.sheetId ?? ""),
    sheetGid: String(value.sheetGid ?? ""),
    createdAt: Number(value.createdAt) || 0,
    groupCount: Number(value.groupCount) || 0,
    ...(value.startDate ? { startDate: String(value.startDate) } : {}),
    ...(value.endDate ? { endDate: String(value.endDate) } : {}),
  };
}

/** provisional: 지난번 번호로 먼저 그린 목록. 서버가 확인한 목록이 곧 다시 온다. */
type Listener = { cb: (retreats: Retreat[], provisional?: true) => void; onError?: (error: Error) => void };
type Entry = { values: Record<string, unknown>; ready: Set<string>; failed: boolean; offs: (() => void)[] };

/** 마지막 화면이 떠난 뒤 구독을 유지하는 시간. */
const KEEP_MS = 5 * 60_000;
const REFRESH_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
/** rtdb 구독은 연결이 끊기면 오류 없이 계속 기다린다. 첫 값이 이때까지 없으면 화면의 로딩을 오류로 끝낸다. */
const FIRST_VALUE_TIMEOUT_MS = 20_000;

/** 서버가 로그인·권한을 이유로 거절했다. 일시적인 연결 실패와 달리 가진 목록도 더 보이지 않는다. */
class RetreatListDeniedError extends Error {}

async function fetchRetreatIds(uid: string, signal: AbortSignal): Promise<string[]> {
  const user = auth.currentUser;
  if (user?.uid !== uid) throw new Error("로그인 계정이 바뀌었습니다.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid || signal.aborted) throw new Error("수련회 목록 조회가 종료되었습니다.");
  const response = await fetch("/api/retreat-ids", {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal,
  });
  const body = await response.json().catch(() => null);
  if (response.status === 401 || response.status === 403) {
    writeKnownIds("retreats", uid, []);
    throw new RetreatListDeniedError("수련회 목록을 볼 권한을 확인하지 못했습니다.");
  }
  if (!response.ok || !Array.isArray(body?.ids) || body.ids.some((id: unknown) =>
    typeof id !== "string" || !id || /[.#$\[\]/\u0000-\u001f\u007f]/.test(id))) {
    throw new Error("수련회 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
  if (auth.currentUser?.uid !== uid) throw new Error("로그인 계정이 바뀌었습니다.");
  // 회의록의 수련회 고르기처럼 받은 순서를 그대로 보이는 화면이 있어 예전 구독의 키 순서를 지킨다.
  const ids = [...new Set<string>(body.ids)].sort(compareKeys);
  writeKnownIds("retreats", uid, ids);
  return ids;
}

const stores = new Map<string, ReturnType<typeof createStore>>();

function createStore(uid: string) {
  const listeners = new Set<Listener>();
  const entries = new Map<string, Entry>();
  let disposed = false, discovered = false, refreshing = false, refreshAgain = false;
  /** 서버 답을 기다리는 동안 지난번 번호로 먼저 읽는 중. */
  let guessing = false;
  let value: Retreat[] | undefined;
  let valueConfirmed = false;
  let error: Error | undefined;
  let controller: AbortController | undefined;
  let emitTimer: ReturnType<typeof setTimeout> | undefined;
  let firstValueTimer: ReturnType<typeof setTimeout> | undefined;
  let keepTimer: ReturnType<typeof setTimeout> | undefined;
  const active = () => !disposed && auth.currentUser?.uid === uid;

  const fail = (reason: Error) => {
    if (!active()) return;
    clearTimeout(firstValueTimer);
    value = undefined;
    guessing = false;
    if (!listeners.size) { dispose(); return; } // 기다리는 화면이 없으면 오류를 남겨 두지 않는다.
    if (error) return; // 칸마다 오는 같은 거절을 한 번만 알린다.
    error = reason;
    console.warn("subscribeToRetreats error:", reason);
    [...listeners].forEach((listener) => listener.onError?.(reason));
  };
  const emit = () => {
    if (!active() || !(discovered || guessing) || [...entries.values()].some((entry) =>
      entry.failed || entry.ready.size < RETREAT_SUMMARY_FIELDS.length)) return;
    // 모든 칸이 비었으면 다른 화면에서 지운 수련회다. ID 목록이 갱신되기 전에도 숨긴다.
    const next = [...entries].filter(([, entry]) => Object.values(entry.values).some((field) => field != null))
      .sort(([a], [b]) => compareKeys(a, b))
      .map(([id, entry]) => toRetreatSummary(id, entry.values));
    // 지난번 번호만으로는 "수련회가 없다"고 말하지 않는다.
    if (!discovered && !next.length) return;
    clearTimeout(firstValueTimer);
    if (value && valueConfirmed === discovered && JSON.stringify(next) === JSON.stringify(value)) return;
    value = next;
    valueConfirmed = discovered;
    error = undefined;
    [...listeners].forEach((listener) => deliver(listener, next));
  };
  const deliver = (listener: Listener, list: Retreat[]) => { if (valueConfirmed) listener.cb(list); else listener.cb(list, true); };
  // 한 번에 도착하는 여러 칸을 묶어 반쯤 바뀐 수련회를 보이지 않는다.
  const scheduleEmit = () => { clearTimeout(emitTimer); emitTimer = setTimeout(emit, 0); };

  const attach = (id: string) => {
    const entry: Entry = { values: {}, ready: new Set(), failed: false, offs: [] };
    entries.set(id, entry);
    const current = () => active() && entries.get(id) === entry;
    entry.offs = RETREAT_SUMMARY_FIELDS.map((field) => onValue(ref(db, paths.retreatMetaField(id, field)), (snapshot) => {
      if (!current()) return;
      entry.values[field] = snapshot.val();
      entry.ready.add(field);
      scheduleEmit();
    }, (reason) => {
      if (!current()) return;
      // 지난번 번호가 지금은 막혔을 수 있다. 조용히 빼고 서버 답을 따른다.
      if (!discovered) { detach(id); scheduleEmit(); return; }
      entry.failed = true;
      fail(reason);
    }));
  };
  const detach = (id: string) => {
    const entry = entries.get(id);
    entries.delete(id);
    entry?.offs.forEach((off) => off());
  };

  const refresh = async (): Promise<void> => {
    if (!active()) return;
    if (refreshing) { refreshAgain = true; return; }
    refreshing = true;
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), REQUEST_TIMEOUT_MS);
    if (!value) {
      clearTimeout(firstValueTimer);
      firstValueTimer = setTimeout(() => {
        if (!value) fail(new Error("수련회 목록 응답이 늦어지고 있습니다. 연결 상태를 확인해 주세요."));
      }, FIRST_VALUE_TIMEOUT_MS);
    }
    try {
      const ids = await fetchRetreatIds(uid, controller.signal);
      if (!active()) return;
      for (const [id, entry] of [...entries]) if (!ids.includes(id) || entry.failed) detach(id);
      ids.forEach((id) => { if (!entries.has(id)) attach(id); });
      discovered = true;
      guessing = false;
      scheduleEmit();
    } catch (reason) {
      if (!active()) return;
      // 이미 받은 목록은 구독으로 계속 최신이다. 현장에서 연결이 잠깐 끊겼다고 화면을 오류로 바꾸지 않고 다음 주기에 다시 묻는다.
      if (value && !(reason instanceof RetreatListDeniedError)) console.warn("수련회 ID 목록 갱신 실패:", reason);
      else fail(reason instanceof Error ? reason : new Error("수련회 목록 조회 실패"));
    } finally {
      clearTimeout(timeout);
      refreshing = false;
      if (refreshAgain) { refreshAgain = false; void refresh(); }
    }
  };

  const refreshVisible = () => { if (document.visibilityState !== "hidden" && !refreshing) void refresh(); };
  const refreshTimer = setInterval(refreshVisible, REFRESH_MS);
  window.addEventListener("focus", refreshVisible);
  window.addEventListener("online", refreshVisible);
  document.addEventListener("visibilitychange", refreshVisible);
  // 로그아웃·계정 교체·신원 확인 실패는 유지 시간을 기다리지 않는다.
  const offAuth = onAuthStateChanged(auth, (user) => { if (!user) forgetKnownIds(); if (user?.uid !== uid) dispose(); }, () => dispose());

  function dispose() {
    if (disposed) return;
    disposed = true;
    value = undefined;
    listeners.clear();
    controller?.abort();
    [emitTimer, firstValueTimer, keepTimer].forEach((timer) => clearTimeout(timer));
    clearInterval(refreshTimer);
    window.removeEventListener("focus", refreshVisible);
    window.removeEventListener("online", refreshVisible);
    document.removeEventListener("visibilitychange", refreshVisible);
    offAuth();
    [...entries.keys()].forEach(detach);
    if (stores.get(uid) === store) stores.delete(uid);
  }

  const store = {
    refresh,
    dispose,
    join(listener: Listener) {
      clearTimeout(keepTimer);
      listeners.add(listener);
      if (value) { deliver(listener, value); return; }
      if (!discovered && !entries.size && !error) {
        const known = readKnownIds("retreats", uid);
        guessing = known.length > 0;
        known.forEach(attach);
      }
      // 첫 화면이거나 앞 시도가 실패한 상태다. 지난 오류를 전하지 않고 새로 묻는다.
      if (listeners.size === 1 || error) { error = undefined; void refresh(); }
    },
    leave(listener: Listener) {
      if (!listeners.delete(listener) || listeners.size) return;
      if (value && valueConfirmed && active()) keepTimer = setTimeout(dispose, KEEP_MS);
      else dispose();
    },
  };
  return store;
}

/**
 * 수련회 목록 구독. 같은 로그인의 화면들이 하나를 나눠 쓰고, 마지막 화면이 떠나도 5분은 유지해 돌아오면 바로 전달한다.
 * 빈 목록은 서버가 수련회가 없다고 답한 뒤에만 알린다. 첫 값을 못 받으면 onError로 로딩을 끝낸다.
 */
export function subscribeToRetreats(callback: Listener["cb"], onError?: Listener["onError"]): () => void {
  const uid = auth.currentUser?.uid;
  [...stores].forEach(([owner, store]) => { if (owner !== uid) store.dispose(); });
  if (!uid) { onError?.(new Error("로그인 후 수련회 목록을 열어 주세요.")); return () => {}; }
  const store = stores.get(uid) ?? createStore(uid);
  stores.set(uid, store);
  const listener = { cb: callback, onError };
  store.join(listener);
  return () => store.leave(listener);
}

/** 생성·삭제 성공 후에는 다음 주기까지 기다리지 않고 목록을 갱신한다. 열린 목록이 없으면 아무 일도 하지 않는다. */
export function refreshRetreatList(): void {
  stores.forEach((store) => { void store.refresh(); });
}

/** 수련회 ID만 한 번 읽는다(키 순서). */
export async function getRetreatIds(): Promise<string[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("로그인 후 수련회 목록을 열어 주세요.");
  return fetchRetreatIds(uid, AbortSignal.timeout(REQUEST_TIMEOUT_MS));
}
