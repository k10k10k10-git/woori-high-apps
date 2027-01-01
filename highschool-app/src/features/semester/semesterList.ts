import { get, onValue, ref } from "@/lib/rtdb";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "@/lib/supabaseAuth";
import { forgetKnownIds, readKnownIds, writeKnownIds } from "@/lib/knownIds";
import { paths } from "./paths";
import { semesterSummaryMeta } from "./termPhase";
import type { Semester, SemesterMeta, Session } from "./types";

/** provisional: 지난번 번호로 먼저 그린 목록. 서버가 확인한 목록이 곧 다시 온다. */
type Listener = { cb: (items: Semester[], provisional?: true) => void; onError?: (error: Error) => void; onIds?: (ids: string[]) => void };
type Entry = {
  meta?: SemesterMeta | null;
  sessions?: Record<string, Session>;
  sessionGeneration?: number;
  failed: boolean;
  offMeta: () => void;
  offSessions?: () => void;
};
type Store = {
  listeners: Set<Listener>;
  refresh: () => Promise<void>;
  resume: () => void;
  /** 돌아온 화면의 확인 요청. 이미 묻는 중이면 겹쳐 묻지 않는다. */
  revalidate: () => void;
  current: () => { value?: Semester[]; provisional: boolean; error?: Error; pendingIds?: string[] };
  /** 기기가 잠들어 정리 타이머가 늦었으면 오래된 값을 쓰지 않는다. */
  expired: () => boolean;
  /** 마지막 화면이 떠났을 때: 받은 목록이 있으면 구독만 유지하고, 없거나 실패했으면 바로 취소한다. */
  release: () => void;
  dispose: () => void;
};
const stores = new Map<string, Store>();
/** 마지막 화면이 떠난 뒤 받은 목록과 구독을 두는 시간. 메뉴를 옮길 때마다 처음부터 다시 읽지 않는다. */
const KEEP_MS = 5 * 60_000;

function discard(uid: string, store: Store): void {
  if (stores.get(uid) === store) stores.delete(uid);
  store.dispose();
}

async function fetchIds(uid: string, signal: AbortSignal): Promise<string[]> {
  const user = auth.currentUser;
  if (user?.uid !== uid) throw new Error("로그인 계정이 바뀌었습니다.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid || signal.aborted) throw new Error("학기 목록 조회가 종료되었습니다.");
  const response = await fetch("/api/semester-ids", {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal,
  });
  const body = await response.json().catch(() => null);
  if (response.status === 401 || response.status === 403) writeKnownIds("semesters", uid, []);
  if (!response.ok || !Array.isArray(body?.ids) || body.ids.some((id: unknown) =>
    typeof id !== "string" || !id || /[.#$\[\]/\u0000-\u001f\u007f]/.test(id))) {
    throw new Error("학기 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
  if (auth.currentUser?.uid !== uid) throw new Error("로그인 계정이 바뀌었습니다.");
  const ids = [...new Set<string>(body.ids)];
  writeKnownIds("semesters", uid, ids);
  return ids;
}

function createStore(uid: string): Store {
  const owner = auth.currentUser;
  const listeners = new Set<Listener>();
  const entries = new Map<string, Entry>();
  let disposed = false, discovered = false, refreshing = false, refreshAgain = false;
  /** 서버 답을 기다리는 동안 지난번 번호로 먼저 읽는 중. */
  let guessing = false;
  let value: Semester[] | undefined;
  let valueConfirmed = false;
  let pendingIds: string[] | undefined;
  let error: Error | undefined;
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let keepTimer: ReturnType<typeof setTimeout> | undefined;
  let keepUntil = 0;
  const active = () => !disposed && auth.currentUser?.uid === uid;
  const fail = (reason: Error) => {
    if (!active()) return;
    error = reason;
    value = undefined;
    guessing = false;
    pendingIds = undefined;
    listeners.forEach((listener) => listener.onError?.(reason));
    // 보는 화면 없이 유지하던 중의 실패는 남기지 않는다. 다음 화면이 새로 시도한다.
    if (!listeners.size) discard(uid, store);
  };
  const emit = () => {
    if (!active() || !(discovered || guessing) || [...entries.values()].some((entry) =>
      entry.failed || entry.meta === undefined || (entry.meta && !entry.meta.startDate && entry.sessions === undefined)
      || (entry.meta && !entry.meta.endDate && entry.sessions === undefined))) return;
    const next = [...entries].flatMap(([id, entry]) => entry.meta
      ? [{ id, meta: semesterSummaryMeta(entry.meta, entry.sessions) }] : [])
      .sort((a, b) => b.id.localeCompare(a.id));
    // 지난번 번호만으로는 "학기가 없다"고 말하지 않는다.
    if (!discovered && !next.length) return;
    if (valueConfirmed === discovered && JSON.stringify(next) === JSON.stringify(value)) return;
    value = next;
    valueConfirmed = discovered;
    error = undefined;
    pendingIds = undefined;
    listeners.forEach((listener) => { if (discovered) listener.cb(next); else listener.cb(next, true); });
  };
  const stopEntry = (entry: Entry) => { entry.offMeta(); entry.offSessions?.(); };
  const attach = (id: string) => {
    if (disposed) return;
    const entry: Entry = { failed: false, offMeta: () => {} };
    entries.set(id, entry);
    const current = () => active() && entries.get(id) === entry;
    const onError = (reason: Error) => {
      if (!current()) return;
      // 지난번 번호가 지금은 막혔을 수 있다. 조용히 빼고 서버 답을 따른다.
      if (guessing) { entries.delete(id); stopEntry(entry); emit(); return; }
      entry.failed = true;
      fail(reason);
    };
    entry.offMeta = onValue(ref(db, paths.semesterMeta(id)), (snapshot) => {
      if (!current()) return;
      entry.meta = snapshot.val() as SemesterMeta | null;
      // 기간이 명시된 학기는 회차를 받지 않고, 기존 기간 추정만 보존한다.
      if (entry.meta && (!entry.meta.startDate || !entry.meta.endDate)) {
        if (!entry.offSessions) {
          const generation = entry.sessionGeneration = (entry.sessionGeneration ?? 0) + 1;
          entry.offSessions = onValue(ref(db, paths.sessions(id)), (sessions) => {
            if (!current() || entry.sessionGeneration !== generation) return;
            entry.sessions = sessions.val() ?? {};
            emit();
          }, (reason) => { if (entry.sessionGeneration === generation) onError(reason); });
        }
      } else {
        entry.sessionGeneration = (entry.sessionGeneration ?? 0) + 1;
        entry.offSessions?.();
        entry.offSessions = undefined;
        entry.sessions = undefined;
      }
      emit();
    }, onError);
    // 등록하는 동안 폐기됐으면 방금 만든 구독도 남기지 않는다.
    if (disposed) stopEntry(entry);
  };
  const refresh = async () => {
    if (!active()) return;
    if (refreshing) { refreshAgain = true; return; }
    refreshing = true;
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 15000);
    try {
      const ids = await fetchIds(uid, controller.signal);
      if (!active()) return;
      discovered = false;
      for (const [id, entry] of entries) {
        if (!ids.includes(id) || entry.failed) { entries.delete(id); stopEntry(entry); }
      }
      if (value === undefined || !valueConfirmed) {
        // 같은 차례에 붙은 구독은 한 번의 왕복으로 함께 읽힌다.
        pendingIds = ids;
        listeners.forEach((listener) => listener.onIds?.(ids));
      }
      ids.forEach((id) => { if (!entries.has(id)) attach(id); });
      discovered = true;
      guessing = false;
      emit();
    } catch (reason) {
      if (active()) { discovered = false; fail(reason instanceof Error ? reason : new Error("학기 목록 조회 실패")); }
    } finally {
      clearTimeout(timeout);
      refreshing = false;
      if (refreshAgain) { refreshAgain = false; void refresh(); }
    }
  };
  const refreshVisible = () => { if (document.visibilityState !== "hidden") void refresh(); };
  const pause = () => {
    clearInterval(timer);
    timer = undefined;
    window.removeEventListener("focus", refreshVisible);
    window.removeEventListener("online", refreshVisible);
    document.removeEventListener("visibilitychange", refreshVisible);
  };
  const resume = () => {
    clearTimeout(keepTimer);
    if (timer !== undefined) return;
    timer = setInterval(refreshVisible, 60000);
    window.addEventListener("focus", refreshVisible);
    window.addEventListener("online", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
  };
  // 로그아웃·계정 교체는 유지 시간을 기다리지 않는다. 알림 값 대신 현재 계정을 직접 본다.
  const checkAccount = () => { if (!auth.currentUser) forgetKnownIds(); if (!active() || (!listeners.size && auth.currentUser !== owner)) discard(uid, store); };
  const offAuth = onAuthStateChanged(auth, checkAccount, checkAccount);
  const store: Store = {
    listeners,
    refresh,
    resume,
    revalidate: () => { if (!refreshing) void refresh(); },
    current: () => ({ value, provisional: !valueConfirmed, error, pendingIds }),
    expired: () => !listeners.size && Date.now() >= keepUntil,
    release() {
      if (!active() || value === undefined || !valueConfirmed) { discard(uid, store); return; }
      pause();
      keepUntil = Date.now() + KEEP_MS;
      keepTimer = setTimeout(() => discard(uid, store), KEEP_MS);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      controller?.abort();
      clearTimeout(keepTimer);
      pause();
      offAuth();
      entries.forEach(stopEntry);
      entries.clear();
      value = undefined;
      error = undefined;
    },
  };
  const known = readKnownIds("semesters", uid);
  if (known.length) {
    guessing = true;
    pendingIds = known;
    known.forEach(attach);
  }
  return store;
}

/**
 * 같은 로그인 화면들이 ID 탐색과 meta 구독을 공유한다. 출석·신청 원장은 구독하지 않는다.
 * onIds 는 첫 목록이 완성되기 전에 서버가 허용한 ID를 먼저 알려, 학기별 읽기를 meta 와 함께 시작하게 한다.
 * meta 없는 저장 공간도 섞여 있으므로 화면에 표시하지 않고, 받는 쪽이 자기 권한으로 걸러 쓴다.
 */
export function subscribeSemesters(cb: Listener["cb"], onError?: Listener["onError"], onIds?: Listener["onIds"]): () => void {
  const uid = auth.currentUser?.uid;
  // 계정 변경 알림보다 화면이 먼저 붙어도 이전 사람의 목록이 남지 않게 한다.
  for (const [owner, kept] of stores) if (owner !== uid || kept.expired()) discard(owner, kept);
  if (!uid) { onError?.(new Error("로그인 후 학기 목록을 열어 주세요.")); return () => {}; }
  let store = stores.get(uid);
  if (!store) { store = createStore(uid); stores.set(uid, store); }
  const shared = store;
  const listener = { cb, onError, onIds };
  const first = shared.listeners.size === 0;
  shared.listeners.add(listener);
  shared.resume();
  const current = shared.current();
  if (current.error) onError?.(current.error);
  else if (current.value) { if (current.provisional) cb(current.value, true); else cb(current.value); }
  else if (current.pendingIds) onIds?.(current.pendingIds);
  if (current.error) void shared.refresh();
  else if (first) shared.revalidate();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    shared.listeners.delete(listener);
    if (!shared.listeners.size) shared.release();
  };
}

/** 생성·삭제 성공 후에는 다음 주기까지 기다리지 않고 목록을 갱신한다. */
export function refreshSemesterList(): void {
  const uid = auth.currentUser?.uid;
  if (uid) void stores.get(uid)?.refresh();
}

export async function getSemesterIds(): Promise<string[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("로그인 후 학기 목록을 열어 주세요.");
  return fetchIds(uid, AbortSignal.timeout(15000));
}

export async function getSemesters(): Promise<Semester[]> {
  const uid = auth.currentUser?.uid;
  const ids = await getSemesterIds();
  const items = await Promise.all(ids.map(async (id) => {
    const meta = (await get(ref(db, paths.semesterMeta(id)))).val() as SemesterMeta | null;
    if (!meta) return null;
    const sessions = meta.startDate && meta.endDate ? undefined : (await get(ref(db, paths.sessions(id)))).val() ?? {};
    return { id, meta: semesterSummaryMeta(meta, sessions) };
  }));
  if (auth.currentUser?.uid !== uid) throw new Error("로그인 계정이 바뀌었습니다.");
  return items.filter((item): item is Semester => item !== null).sort((a, b) => b.id.localeCompare(a.id));
}
