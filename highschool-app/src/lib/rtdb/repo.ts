// RTDB 저장소 엔진 — Firebase SDK 의 Repo·SyncTree 자리를 Supabase RPC + Realtime 로 채운다.
//
// 데이터 세 겹:
//  1) serverRoot: 서버에서 읽어 온 트리. 구독 중인 위치("뿌리")만 들고 있고, 구독이 끝나면 버린다.
//     버린 값은 held 에 잠깐 따로 남겨, 탭을 옮겼다 돌아오면 먼저 보여 주고 뒤에서 다시 확인한다.
//  2) overlays: 아직 서버가 확인하지 않은 쓰기(pending)와, 확인됐지만 새로 읽기 전인 쓰기(acked).
//     화면 값 = serverRoot 위에 overlays 를 순서대로 덮은 것. 그래서 쓰기는 즉시 보이고, 거부되면 빠진다.
//  3) views: 같은 경로·같은 query 의 구독 묶음. 값이 바뀔 때마다 이전 값과 비교해 이벤트를 만든다.
//
// 서버와 맞추기: Realtime 으로 `rtdb.changes` INSERT(바뀐 경로)를 받으면, 겹치는 뿌리만 다시 읽는다.
// 같은 알림을 비공개 Broadcast 채널 `rtdb:changes`(이벤트 `changes`, 내용 `{ id, paths }`)로도 받는다 — 옮겨 가는 동안 두 길이
// 함께 오므로 같은 변경 번호는 한 번만 처리한다(DB 0131 뒤 0132 가 옛 길을 닫는다). 연결 상태는 둘 중 하나라도 붙어 있으면 연결이고, 한 길이라도 끊겼다 다시 붙으면 구독을 모두 다시 읽는다.
// 뿌리 아래 경로가 바뀌면 그 경로만 읽어 끼워 넣는다(splice). 읽기는 짧게 묶어서 두 줄로 보낸다: 처음 읽기(새 탭)와
// 다시 읽기. 겹치는 경로는 어느 줄이든 동시에 읽지 않는다 — 그래서 늦게 보낸 읽기가 먼저 보낸 읽기에 덮이지 않는다.
import { getDeniedError, listenDeniedError, offlineError, rtdbError, transactionError, writeDeniedError } from "./errors";
import { canHold, changesRoles, stripPrivate } from "./holdPolicy";
import { nodeToValue } from "./ordering";
import { isAncestorOrSelf, isInfoPath, normalizePath, pathSegments, pathsOverlap, relativePath } from "./path";
import { applyQuery, orderedKeys, type QueryParams } from "./queryParams";
import { ReferenceImpl, type QueryImpl, type RepoHandle } from "./reference";
import { DataSnapshot } from "./snapshot";
import { deepEqual, getChild, isBranch, normalize, reconcile, setChild, type Node } from "./tree";
import { RtdbTransport, type RealtimeChannelLike, type RpcOutcome, type SupabaseLike } from "./transport";
import { resolveLocally, toServerJson, validateData } from "./values";
import { countRealtime, createRealtimeStats, noteRealtimeStatus } from "./realtimeStats";

export type ListenerType = "value" | "child_added" | "child_changed" | "child_removed";
export type ListenerCallback = (snapshot: DataSnapshot, previousChildName?: string | null) => unknown;

export interface RepoOptions {
  /** Supabase 클라이언트. 처음 쓸 때 부른다(환경 변수가 없어도 import 만으로는 실패하지 않게). */
  client: () => SupabaseLike;
  /** DatabaseReference.toString() 앞부분. */
  url?: string;
  /** Realtime 구독을 켤지. 기본: 브라우저에서만. */
  realtime?: boolean;
  /** online/offline·로그인 변경 감시. 기본: 브라우저에서만. */
  watchEnvironment?: boolean;
  /** 변경 알림을 묶는 시간(ms). */
  refreshDelayMs?: number;
  /** n 번째 재시도 전 대기(ms). */
  retryDelayMs?: (attempt: number) => number;
  /** 로컬 반영과 push ID 에 쓰는 시각. */
  now?: () => number;
  /** 구독이 끝난 값을 남겨 두는 시간(ms). 0 이면 남기지 않는다. */
  holdMs?: number;
  /** 남겨 두는 경로 수 상한(넘으면 오래된 것부터 버린다). */
  holdLimit?: number;
}

export class TransactionResult {
  constructor(readonly committed: boolean, readonly snapshot: DataSnapshot) {}

  toJSON(): object {
    return { committed: this.committed, snapshot: this.snapshot.toJSON() };
  }
}

interface Registration {
  readonly type: ListenerType;
  readonly callback: ListenerCallback;
  readonly cancel?: (error: Error) => unknown;
  readonly onlyOnce: boolean;
  readonly view: View;
  active: boolean;
  initialized: boolean;
}

interface View {
  readonly id: string;
  readonly path: string;
  readonly params: QueryParams;
  readonly registrations: Registration[];
  /** 마지막으로 알린 값(query 적용 후). undefined 면 아직 알린 적 없음. */
  last: Node | undefined;
}

interface Overlay {
  entries: Array<[string, Node]>;
  state: "pending" | "acked";
  /** 이 번호 이상의 읽기는 서버가 이 쓰기를 받은 뒤에 보낸 것이다(확인은 settleOverlays 가 경로마다 한다). */
  confirmSeq: number;
}

/** 서버에 보낸 읽기 하나. */
interface Batch {
  readonly seq: number;
  readonly paths: Set<string>;
  /** first: 아직 값이 없는 뿌리의 처음 읽기. refresh: 이미 보이는 값의 다시 읽기. */
  readonly lane: "first" | "refresh";
  /** 보낼 때 아직 읽지 않았거나 다른 줄에서 읽는 중이던 경로. */
  readonly left: string[];
  /** 보낸 뒤 구독이 없는 동안 바뀐 경로(다시 구독하면 이 응답만으로는 모자란다). */
  readonly missed: Set<string>;
}

/** 구독이 끝난 뿌리의 마지막 서버 값. changed 와 겹치는 구독에는 쓰지 않는다. */
interface Held {
  readonly node: Node;
  readonly until: number;
  readonly changed: Set<string>;
}

interface QueueItem {
  run(): Promise<void>;
}

const DENIED_MARKER = "__denied";
/** 한 뿌리 아래 바뀐 경로가 이보다 많으면 뿌리 전체를 다시 읽는다. */
const SPLICE_LIMIT = 20;
const MAX_TRANSACTION_TRIES = 25;
const MAX_REMEMBERED_CHANGES = 1000;
/** get() 이 끊김을 만나면 Firebase 처럼 잠깐(약 3초) 다시 시도한 뒤 포기한다. */
const GET_RETRIES = 2;
const DEFAULT_HOLD_MS = 5 * 60_000;
const DEFAULT_HOLD_LIMIT = 60;
/** 동시에 보내는 처음 읽기 수. 탭을 빠르게 옮겨도 요청이 한없이 쌓이지 않게 한다. */
const MAX_FIRST_READS = 3;

const defaultRetryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000);

function isDenied(value: unknown): boolean {
  return isBranch(value as Node) && (value as Record<string, unknown>)[DENIED_MARKER] === true;
}

/** 서로 덮지 않는 경로만 남긴다. */
function withoutCovered(paths: string[]): string[] {
  const unique = [...new Set(paths)];
  return unique.filter((path) => !unique.some((other) => other !== path && isAncestorOrSelf(other, path)));
}

/**
 * 한 뿌리 아래 바뀐 경로가 많으면 가장 깊은 것부터 부모로 올려 SPLICE_LIMIT 개 이하로 줄인다.
 * 예: 참가자 127명 일괄 저장 → `retreats/x/participants` 하나만 읽는다(뿌리 `retreats` 전체가 아니라).
 */
function coarsen(root: string, paths: string[]): string[] {
  let list = withoutCovered(paths);
  const rootDepth = pathSegments(root).length;
  while (list.length > SPLICE_LIMIT) {
    const depth = Math.max(...list.map((path) => pathSegments(path).length));
    if (depth <= rootDepth + 1) return [root];
    list = withoutCovered(list.map((path) => (pathSegments(path).length === depth ? path.slice(0, path.lastIndexOf("/")) : path)));
  }
  return list.includes(root) ? [root] : list;
}

let channelCounter = 0;

export class Repo implements RepoHandle {
  readonly url: string;
  private readonly client: () => SupabaseLike;
  private readonly transport: RtdbTransport;
  private readonly realtimeEnabled: boolean;
  private readonly watchEnvironment: boolean;
  private readonly refreshDelayMs: number;
  private readonly retryDelayMs: (attempt: number) => number;
  readonly now: () => number;

  private serverRoot: Node = null;
  private infoRoot: Node = { ".info": { connected: false, serverTimeOffset: 0 } };
  private readonly views = new Map<string, View>();
  private roots: string[] = [];
  private readonly loaded = new Set<string>();
  private overlays: Overlay[] = [];

  private readonly queue: QueueItem[] = [];
  private pumping = false;

  private readonly dirty = new Set<string>();
  private readonly batches = new Set<Batch>();
  private firstTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshDueAt = Infinity;
  private refreshFailures = 0;
  private nextSeq = 1;

  private readonly holdMs: number;
  private readonly holdLimit: number;
  private readonly held = new Map<string, Held>();
  private heldTimer: ReturnType<typeof setTimeout> | null = null;
  /** 남긴 값으로 먼저 보여 주고 서버 확인을 기다리는 뿌리. until: 그 값이 유효한 시한, changed: 그 뒤 바뀜. */
  private readonly unverified = new Map<string, { until: number; changed: boolean }>();

  private readonly events: Array<() => void> = [];
  private draining = false;

  private started = false;
  private disposed = false;
  private channel: RealtimeChannelLike | null = null;
  private broadcastChannel: RealtimeChannelLike | null = null;
  /** 길마다 붙어 있는지(postgres_changes·broadcast). 하나라도 참이면 연결. */
  private readonly channelUp = new Map<"changes" | "broadcast", boolean>();
  /** 한 번이라도 붙었던 길(그 길이 끊겼다 다시 붙으면 그 사이 알림을 놓쳤을 수 있다). */
  private readonly channelEverUp = new Set<"changes" | "broadcast">();
  /** 이미 처리한 변경 번호(두 길로 같은 알림이 오면 두 번째는 버린다). */
  private readonly seenChanges = new Set<number>();
  /** 옮기는 동안의 확인용 건수(realtimeStats.ts). */
  readonly realtimeStats = createRealtimeStats();
  private realtimeSubscribed = false;
  private browserOnline = true;
  private networkOffline = false;
  private infoConnected = false;
  private retryWaiters: Array<() => void> = [];
  private readonly cleanups: Array<() => void> = [];
  /** Realtime 으로 먼저 본 변경 번호 → 그 변경을 담는 새로고침 번호. */
  private readonly notified = new Map<number, number>();
  /** 응답으로 먼저 받은 내 쓰기의 변경 번호(나중에 Realtime 으로 오면 다시 읽지 않는다). */
  private readonly ackedChanges = new Set<number>();
  private authUser: string | null | undefined = undefined;

  constructor(options: RepoOptions) {
    const browser = typeof window !== "undefined";
    this.transport = new RtdbTransport(options.client);
    this.client = options.client;
    this.url = options.url ?? "rtdb:";
    this.realtimeEnabled = options.realtime ?? browser;
    this.watchEnvironment = options.watchEnvironment ?? browser;
    this.refreshDelayMs = options.refreshDelayMs ?? 30;
    this.retryDelayMs = options.retryDelayMs ?? defaultRetryDelay;
    this.now = options.now ?? Date.now;
    this.holdMs = options.holdMs ?? DEFAULT_HOLD_MS;
    this.holdLimit = options.holdLimit ?? DEFAULT_HOLD_LIMIT;
  }

  // ── 시작·정리 ─────────────────────────────────────────────

  /** Realtime·환경 감시를 켠다. 여러 번 불러도 한 번만 한다. */
  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    if (this.watchEnvironment && typeof window !== "undefined") {
      this.browserOnline = typeof navigator === "undefined" || navigator.onLine !== false;
      const online = () => {
        this.browserOnline = true;
        this.setNetworkOffline(false);
        this.refreshAllRoots();
      };
      const offline = () => {
        this.browserOnline = false;
        this.updateInfo();
      };
      window.addEventListener("online", online);
      window.addEventListener("offline", offline);
      this.cleanups.push(() => {
        window.removeEventListener("online", online);
        window.removeEventListener("offline", offline);
      });
    }
    if (this.watchEnvironment) this.watchAuth();
    if (this.realtimeEnabled) this.startRealtime();
  }

  private watchAuth(): void {
    try {
      const subscription = this.client().auth?.onAuthStateChange?.((_event, session) => {
        const uid = session?.user?.id ?? null;
        if (this.authUser === undefined) {
          this.authUser = uid;
          return;
        }
        if (uid === this.authUser) return;
        this.authUser = uid;
        this.forgetAccount();
        // 로그인 사용자가 바뀌면 Firebase 처럼 모든 구독을 새 권한으로 다시 읽는다(거부되면 cancel).
        // supabase-js 는 이 콜백 안에서 다른 호출을 하면 막힐 수 있어 다음 차례로 미룬다.
        setTimeout(() => this.refreshAllRoots(), 0);
      }) as { data?: { subscription?: { unsubscribe?: () => void } } } | undefined;
      const unsubscribe = subscription?.data?.subscription?.unsubscribe;
      if (unsubscribe) this.cleanups.push(() => unsubscribe.call(subscription?.data?.subscription));
    } catch (error) {
      console.warn("[rtdb] 로그인 상태 감시를 시작하지 못했습니다.", error);
    }
  }

  private startRealtime(): void {
    if (this.channel) return;
    try {
      const client = this.client();
      channelCounter += 1;
      const channel = client.channel(`rtdb-changes-${channelCounter}`);
      channel.on("postgres_changes", { event: "INSERT", schema: "rtdb", table: "changes" }, (payload) => {
        countRealtime(this.realtimeStats, "changes", payload?.new, this.seenChanges);
        this.onRealtimeChange(payload?.new);
      });
      channel.subscribe((status) => this.onRealtimeStatus("changes", status));
      this.channel = channel;
      this.cleanups.push(() => {
        try {
          client.removeChannel?.(channel);
        } catch {
          // 정리 중 오류는 무시한다.
        }
      });
    } catch (error) {
      console.warn("[rtdb] 실시간 연결을 시작하지 못했습니다.", error);
    }
    this.startBroadcast();
  }

  /** 같은 알림의 Broadcast 길(비공개 채널). 받을 권한은 DB 정책이 채널에 들어올 때 본다. 실패해도 옛 길은 그대로다. */
  private startBroadcast(): void {
    if (this.broadcastChannel) return;
    try {
      const client = this.client();
      const channel = client.channel("rtdb:changes", { config: { private: true } });
      channel.on("broadcast", { event: "changes" }, (message) => {
        countRealtime(this.realtimeStats, "broadcast", message?.payload, this.seenChanges);
        this.onRealtimeChange(message?.payload);
      });
      this.broadcastChannel = channel;
      const subscribe = () => {
        if (this.disposed) return;
        channel.subscribe((status) => this.onRealtimeStatus("broadcast", status));
      };
      // 비공개 채널은 들어갈 때 로그인 토큰이 있어야 한다. setAuth 가 없거나 실패해도 들어가 본다(거부되면 옛 길로 받는다).
      let auth: unknown;
      try {
        auth = client.realtime?.setAuth?.();
      } catch {
        auth = undefined;
      }
      if (auth && typeof (auth as PromiseLike<unknown>).then === "function") {
        void Promise.resolve(auth).then(subscribe, subscribe);
      } else {
        subscribe();
      }
      this.cleanups.push(() => {
        try {
          client.removeChannel?.(channel);
        } catch {
          // 정리 중 오류는 무시한다.
        }
      });
    } catch (error) {
      console.warn("[rtdb] 실시간 알림(broadcast)을 시작하지 못했습니다.", error);
    }
  }

  /** 시험·정리용: 타이머와 감시를 모두 끈다. */
  dispose(): void {
    this.disposed = true;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    if (this.firstTimer) clearTimeout(this.firstTimer);
    this.firstTimer = null;
    this.clearHeld();
    this.cleanups.splice(0).forEach((cleanup) => cleanup());
    this.retryWaiters.splice(0).forEach((wake) => wake());
  }

  // ── 연결 상태 ─────────────────────────────────────────────

  private onRealtimeStatus(kind: "changes" | "broadcast", status: string): void {
    noteRealtimeStatus(this.realtimeStats, kind, status);
    const wasUp = this.channelUp.get(kind) === true;
    // 다시 붙음: 전에 붙었던 길이 내려갔다 붙거나, 처음부터 거부·끊김을 알렸던 길(로그인 전 등)이 나중에 처음 붙는 경우.
    const rejoined = status === "SUBSCRIBED" && !wasUp && (this.channelEverUp.has(kind) || this.channelUp.has(kind));
    this.channelUp.set(kind, status === "SUBSCRIBED");
    if (status === "SUBSCRIBED") this.channelEverUp.add(kind);
    else this.clearHeld(); // 한 길이라도 내려가면 남긴 값이 바뀌었는지 알 수 없다.
    const up = [...this.channelUp.values()].some(Boolean);
    if (up) {
      if (this.realtimeSubscribed) {
        // 이미 연결 중: 한 길이 끊겼다 "다시" 붙었으면 그 길로 올 알림을 놓쳤을 수 있으니 모두 다시 읽는다
        // (다른 길이 붙어 있어도 그 길이 알림을 싣고 있다고 장담할 수 없다 — 옛 길이 닫힌 뒤가 그렇다).
        // 처음 붙는 두 번째 길은 다시 읽지 않는다(처음 읽기와 첫 길이 이미 맞췄다).
        if (rejoined) this.refreshAllRoots();
        return;
      }
      this.realtimeSubscribed = true;
      this.setNetworkOffline(false);
      this.updateInfo();
      // 끊긴 동안(또는 처음 연결 전) 놓친 변경이 있을 수 있으니 구독 중인 뿌리를 모두 다시 읽는다.
      this.refreshAllRoots();
      this.wakeRetries();
      return;
    }
    this.realtimeSubscribed = false;
    this.updateInfo();
  }

  private setNetworkOffline(offline: boolean): void {
    if (this.networkOffline === offline) return;
    this.networkOffline = offline;
    this.updateInfo();
    if (!offline) {
      this.wakeRetries();
      this.scheduleRefresh(0);
    }
  }

  private updateInfo(): void {
    const connected = this.realtimeSubscribed && this.browserOnline && !this.networkOffline;
    if (connected === this.infoConnected) return;
    this.infoConnected = connected;
    if (!connected) this.clearHeld();
    this.infoRoot = { ".info": { connected, serverTimeOffset: 0 } };
    this.recomputeOverlapping([".info"]);
    this.drain();
  }

  private waitBeforeRetry(attempt: number): Promise<void> {
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const wake = () => {
        if (timer) clearTimeout(timer);
        this.retryWaiters = this.retryWaiters.filter((waiter) => waiter !== wake);
        resolve();
      };
      if (this.disposed) {
        resolve();
        return;
      }
      timer = setTimeout(wake, this.retryDelayMs(attempt));
      this.retryWaiters.push(wake);
    });
  }

  private wakeRetries(): void {
    this.retryWaiters.slice().forEach((wake) => wake());
  }

  // ── 구독 ─────────────────────────────────────────────────

  addListener(query: QueryImpl, type: ListenerType, callback: ListenerCallback, cancel: ((error: Error) => unknown) | undefined, onlyOnce: boolean): () => void {
    this.start();
    const id = `${query._path}|${query._queryIdentifier}`;
    let view = this.views.get(id);
    const created = !view;
    if (!view) {
      view = { id, path: query._path, params: query._params, registrations: [], last: undefined };
      this.views.set(id, view);
    }
    const registration: Registration = { type, callback, cancel, onlyOnce, view, active: true, initialized: false };
    view.registrations.push(registration);
    if (created && !isInfoPath(view.path)) this.updateRoots();
    const target = view;
    // Firebase 는 이미 아는 값이면 등록 중에 바로 콜백을 부른다. 여기서는 등록 함수가 돌아간 뒤
    // (구독 해제 함수를 받은 뒤) 부르도록 한 박자 미룬다.
    queueMicrotask(() => this.initializeView(target));
    return () => this.removeRegistration(registration);
  }

  private initializeView(view: View): void {
    if (this.views.get(view.id) !== view) return;
    if (!view.registrations.some((registration) => registration.active && !registration.initialized)) return;
    if (!this.isComplete(view.path)) return;
    this.recomputeView(view);
    this.drain();
  }

  private removeRegistration(registration: Registration): void {
    registration.active = false;
    const { view } = registration;
    const index = view.registrations.indexOf(registration);
    if (index >= 0) view.registrations.splice(index, 1);
    if (view.registrations.length === 0 && this.views.get(view.id) === view) {
      this.views.delete(view.id);
      if (!isInfoPath(view.path)) this.updateRoots();
    }
  }

  private cancelView(view: View, error: Error): void {
    for (const registration of view.registrations) {
      if (!registration.active) continue;
      registration.active = false;
      const cancel = registration.cancel;
      if (cancel) this.events.push(() => cancel(error));
    }
    view.registrations.length = 0;
    if (this.views.get(view.id) === view) this.views.delete(view.id);
  }

  /** 구독 경로에서 서버에서 읽을 "뿌리"(다른 구독 경로 아래가 아닌 경로)를 다시 정한다. */
  private updateRoots(): void {
    const paths = [...new Set([...this.views.values()].map((view) => view.path).filter((path) => !isInfoPath(path)))]
      .sort((a, b) => pathSegments(a).length - pathSegments(b).length);
    const roots: string[] = [];
    for (const path of paths) if (!roots.some((root) => isAncestorOrSelf(root, path))) roots.push(path);
    for (const root of roots) {
      if (this.loaded.has(root)) continue;
      // 이미 읽어 둔 상위 구독이 있었다면 그 값이 아직 맞다 — 다시 읽지 않고 넘겨받는다.
      if (this.isLoadedCovered(root)) {
        const seeded = [...this.unverified].find(([mark]) => isAncestorOrSelf(mark, root));
        if (seeded) this.unverified.set(root, { ...seeded[1] });
        this.loaded.add(root);
      } else {
        if (![...this.batches].some((batch) => batch.paths.has(root) && ![...batch.missed].some((path) => pathsOverlap(path, root)))) this.dirty.add(root);
        this.restoreHeld(root);
      }
    }
    this.roots = roots;
    for (const mark of [...this.loaded]) {
      if (!roots.some((root) => isAncestorOrSelf(root, mark))) {
        this.hold(mark);
        this.loaded.delete(mark);
        this.pruneMark(mark, true);
      }
    }
    for (const mark of [...this.loaded]) {
      if (roots.some((root) => root !== mark && this.loaded.has(root) && isAncestorOrSelf(root, mark))) this.loaded.delete(mark);
    }
    for (const path of [...this.dirty]) {
      if (!roots.some((root) => pathsOverlap(root, path))) this.dirty.delete(path);
    }
    this.scheduleRefresh(this.refreshDelayMs);
  }

  // ── 떠난 값 잠깐 남기기 ─────────────────────────────────────

  /**
   * 구독이 끝난 뿌리의 서버 값을 남긴다. 남기는 동안은 서버에 묻지 않고 바뀐 경로만 적는다.
   * 모든 알림 길이 붙어 있을 때만 남긴다 — 그래야 "바뀌지 않았다"고 말할 수 있다.
   */
  private hold(mark: string): void {
    const unverified = this.unverified.get(mark);
    this.unverified.delete(mark);
    this.held.delete(mark);
    const listening = this.infoConnected && this.channelUp.get("changes") === true && this.channelUp.get("broadcast") === true;
    if (this.holdMs <= 0 || typeof this.authUser !== "string" || !listening || !canHold(mark)) return;
    if (this.heldFor(mark)) return; // 상위 경로로 이미 남긴 값과 같다.
    const { node, removed } = stripPrivate(mark, getChild(this.serverRoot, mark));
    const changed = new Set(removed);
    // 아직 못 읽은 변경이 있으면 그 경로는 옛 값이다. 남긴 값을 확인하던 중이었을 뿐이면 처음 시한만 이어 간다.
    const checking = unverified !== undefined && !unverified.changed;
    for (const path of this.unread()) if (pathsOverlap(path, mark) && !(checking && path === mark)) changed.add(path);
    for (const overlay of this.overlays) {
      if (overlay.state === "acked") for (const [path] of overlay.entries) if (pathsOverlap(path, mark)) changed.add(path);
    }
    if ([...changed].some((path) => isAncestorOrSelf(path, mark))) return; // 통째로 옛 값이다.
    for (const under of [...this.held.keys()]) {
      if (isAncestorOrSelf(mark, under) && ![...changed].some((path) => pathsOverlap(path, under))) this.held.delete(under);
    }
    this.held.set(mark, { node, until: checking ? unverified.until : Date.now() + this.holdMs, changed });
    while (this.held.size > this.holdLimit) this.held.delete(this.held.keys().next().value as string);
    this.expireHeld();
  }

  /** 남긴 값이 그대로면 뿌리에 되돌려 바로 보이게 한다. 뿌리는 dirty(또는 읽는 중)로 남아 뒤에서 확인되고, 그동안 get() 은 서버로 간다. */
  private restoreHeld(root: string): void {
    const found = this.heldFor(root);
    if (!found) return;
    const [mark, entry] = found;
    this.serverRoot = setChild(this.serverRoot, root, getChild(entry.node, relativePath(mark, root)));
    this.loaded.add(root);
    this.unverified.set(root, { until: entry.until, changed: false });
    if (mark === root) this.held.delete(mark);
  }

  /** path 에 쓸 수 있는 남긴 값: 시한 안이고 그 뒤 path 와 겹치는 변경이 없다. */
  private heldFor(path: string): [string, Held] | undefined {
    return [...this.held].find(([mark, entry]) => isAncestorOrSelf(mark, path) && entry.until > Date.now()
      && ![...entry.changed].some((changed) => pathsOverlap(changed, path)));
  }

  private dropHeld(path: string): void {
    for (const mark of [...this.held.keys()]) if (pathsOverlap(mark, path)) this.held.delete(mark);
  }

  private isUnverified(path: string): boolean {
    for (const root of this.unverified.keys()) if (isAncestorOrSelf(root, path)) return true;
    return false;
  }

  private expireHeld(): void {
    if (this.heldTimer) clearTimeout(this.heldTimer);
    this.heldTimer = null;
    let next = Infinity;
    for (const [mark, entry] of [...this.held]) {
      if (entry.until <= Date.now()) this.held.delete(mark);
      else next = Math.min(next, entry.until);
    }
    if (next < Infinity) this.heldTimer = setTimeout(() => this.expireHeld(), next - Date.now());
  }

  /** 남긴 값을 모두 버린다. 이미 보여 주고 확인을 기다리는 값도 더는 "그대로"라고 믿지 않는다(다시 떠나도 남기지 않는다). */
  private clearHeld(): void {
    this.held.clear();
    for (const state of this.unverified.values()) state.changed = true;
    if (this.heldTimer) clearTimeout(this.heldTimer);
    this.heldTimer = null;
  }

  /** 로그인 사용자가 바뀌었다: 이전 사람이 읽은 값과 아직 오지 않은 응답을 그 자리에서 버린다. */
  private forgetAccount(): void {
    this.clearHeld();
    this.unverified.clear();
    this.batches.clear(); // 늦게 온 응답은 read 가 버린다.
    this.loaded.clear();
    this.serverRoot = null;
    for (const root of this.roots) this.dirty.add(root);
  }

  /** 경로가 바뀌었음을 구독 밖의 값(남긴 값·보내 둔 읽기)에도 적는다. */
  private noteChange(path: string): void {
    if (changesRoles(path)) this.clearHeld();
    for (const [mark, entry] of this.held) if (pathsOverlap(mark, path)) entry.changed.add(path);
    for (const [root, state] of this.unverified) if (pathsOverlap(root, path)) state.changed = true;
    for (const batch of this.batches) batch.missed.add(path);
  }

  /** 더 이상 구독하지 않는 위치의 서버 값을 버린다. keepRoots 면 그 아래 다른 뿌리 값은 남긴다. */
  private pruneMark(mark: string, keepRoots: boolean): void {
    const keep = keepRoots
      ? this.roots.filter((root) => root !== mark && isAncestorOrSelf(mark, root)).map((root) => [root, getChild(this.serverRoot, root)] as const)
      : [];
    this.serverRoot = setChild(this.serverRoot, mark, null);
    for (const [root, node] of keep) this.serverRoot = setChild(this.serverRoot, root, node);
  }

  private isLoadedCovered(path: string): boolean {
    for (const mark of this.loaded) if (isAncestorOrSelf(mark, path)) return true;
    return false;
  }

  /** 값을 알릴 수 있는가: 서버 값을 읽었거나, 그 위치 전체를 덮는 로컬 쓰기가 있다. */
  private isComplete(path: string): boolean {
    if (isInfoPath(path) || this.isLoadedCovered(path)) return true;
    return this.overlays.some((overlay) => overlay.entries.some(([written]) => isAncestorOrSelf(written, path)));
  }

  // ── 값 계산·이벤트 ──────────────────────────────────────

  /** 화면 값: 서버 값 위에 쓰기를 순서대로 덮는다. */
  private visible(path: string, includeAcked = true, base?: Node): Node {
    let node = base !== undefined ? base : getChild(isInfoPath(path) ? this.infoRoot : this.serverRoot, path);
    for (const overlay of this.overlays) {
      if (!includeAcked && overlay.state === "acked") continue;
      for (const [written, value] of overlay.entries) {
        if (isAncestorOrSelf(written, path)) node = getChild(value, relativePath(written, path));
        else if (isAncestorOrSelf(path, written)) node = setChild(node, relativePath(path, written), value);
      }
    }
    return node;
  }

  private recomputeOverlapping(paths: string[] | "all"): void {
    const targets = [...this.views.values()]
      .filter((view) => paths === "all" || paths.some((path) => pathsOverlap(path, view.path)))
      // Firebase 처럼 깊은 위치의 이벤트를 먼저 낸다.
      .sort((a, b) => pathSegments(b.path).length - pathSegments(a.path).length);
    for (const view of targets) this.recomputeView(view);
  }

  private recomputeView(view: View): void {
    if (this.views.get(view.id) !== view || !this.isComplete(view.path)) return;
    const node = applyQuery(this.visible(view.path), view.params);
    const previous = view.last;
    view.last = node;
    const active = view.registrations.filter((registration) => registration.active);
    const known = active.filter((registration) => registration.initialized);
    // 한 번만 받는 구독은 get 처럼 쓰이므로, 남긴 값이 아니라 확인한 값을 준다.
    const unverified = this.isUnverified(view.path);
    const fresh = active.filter((registration) => !registration.initialized && !(registration.onlyOnce && unverified));
    if (previous !== undefined && known.length > 0 && !deepEqual(previous, node)) this.queueEvents(view, previous, node, known, false);
    if (fresh.length > 0) {
      for (const registration of fresh) registration.initialized = true;
      this.queueEvents(view, null, node, fresh, true);
    }
  }

  private queueEvents(view: View, before: Node, after: Node, registrations: Registration[], initial: boolean): void {
    const reference = new ReferenceImpl(this, view.path);
    const { index } = view.params;
    const childListeners = registrations.filter((registration) => registration.type !== "value");
    if (childListeners.length > 0) {
      const beforeChildren = isBranch(before) ? before : {};
      const afterChildren = isBranch(after) ? after : {};
      const afterOrder = orderedKeys(after, index);
      const previousKey = (key: string) => {
        const position = afterOrder.indexOf(key);
        return position > 0 ? afterOrder[position - 1] : null;
      };
      const has = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);
      const removed = orderedKeys(before, index).filter((key) => !has(afterChildren, key));
      const added = afterOrder.filter((key) => !has(beforeChildren, key));
      const changed = afterOrder.filter((key) => has(beforeChildren, key) && !deepEqual(beforeChildren[key], afterChildren[key]));
      const emit = (type: ListenerType, keys: string[], source: Record<string, Node>) => {
        for (const key of keys) {
          const snapshot = new DataSnapshot(source[key] ?? null, new ReferenceImpl(this, `${view.path ? `${view.path}/` : ""}${key}`));
          for (const registration of childListeners) {
            if (registration.type !== type) continue;
            this.queueCallback(registration, snapshot, type === "child_removed" ? undefined : previousKey(key));
          }
        }
      };
      emit("child_removed", removed, beforeChildren);
      emit("child_added", added, afterChildren);
      emit("child_changed", changed, afterChildren);
    }
    const valueSnapshot = new DataSnapshot(after, reference, index);
    for (const registration of registrations) {
      if (registration.type === "value" && (initial || !deepEqual(before, after))) this.queueCallback(registration, valueSnapshot);
    }
  }

  private queueCallback(registration: Registration, snapshot: DataSnapshot, previousKey?: string | null): void {
    this.events.push(() => {
      if (!registration.active) return;
      if (registration.onlyOnce) this.removeRegistration(registration);
      // Firebase 와 같은 인자: value 는 (snapshot, null), child_removed 는 (snapshot).
      if (registration.type === "child_removed") registration.callback(snapshot);
      else registration.callback(snapshot, registration.type === "value" ? null : previousKey ?? null);
    });
  }

  /** 모은 이벤트를 순서대로 부른다. 콜백 안의 쓰기·구독이 만든 이벤트는 뒤에 이어 붙는다. */
  private drain(): void {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.events.length > 0) {
        const event = this.events.shift()!;
        try {
          event();
        } catch (error) {
          // Firebase exceptionGuard 처럼 한 콜백의 예외가 다른 콜백을 막지 않게 따로 던진다.
          setTimeout(() => {
            throw error;
          }, 0);
        }
      }
    } finally {
      this.draining = false;
    }
  }

  // ── 읽기 ─────────────────────────────────────────────────

  async get(query: QueryImpl): Promise<DataSnapshot> {
    this.start();
    const { _path: path, _params: params } = query;
    const reference = new ReferenceImpl(this, path);
    if (isInfoPath(path)) return new DataSnapshot(applyQuery(this.visible(path), params), reference, params.index);
    // Firebase 처럼 구독 중이라 이미 아는 값이면 서버에 묻지 않는다. 다시 읽기를 기다리는 중이면 서버에 묻는다.
    if (this.isLoadedCovered(path) && !this.isStale(path)) {
      return new DataSnapshot(applyQuery(this.visible(path), params), reference, params.index);
    }
    for (let attempt = 0; ; attempt += 1) {
      const outcome = await this.transport.get(path);
      if (outcome.ok) {
        this.setNetworkOffline(false);
        const node = this.visible(path, false, normalize(outcome.data));
        return new DataSnapshot(applyQuery(node, params), reference, params.index);
      }
      if (outcome.kind === "denied") this.dropHeld(path);
      if (outcome.kind === "denied" || outcome.kind === "invalid") throw getDeniedError(outcome.message);
      if (outcome.kind !== "network") throw rtdbError("UNKNOWN_ERROR", outcome.message || "get failed");
      this.setNetworkOffline(true);
      if (attempt >= GET_RETRIES) throw offlineError();
      await this.waitBeforeRetry(attempt);
    }
  }

  private isStale(path: string): boolean {
    return this.unread().some((unread) => pathsOverlap(unread, path));
  }

  /** 아직 읽지 않았거나 읽는 중인 경로. */
  private unread(): string[] {
    return [...this.dirty, ...[...this.batches].flatMap((batch) => [...batch.paths])];
  }

  private isReading(path: string): boolean {
    return [...this.batches].some((batch) => [...batch.paths].some((reading) => pathsOverlap(reading, path)));
  }

  // ── 서버 다시 읽기 ───────────────────────────────────────

  private refreshAllRoots(): void {
    this.clearHeld(); // 놓친 알림이 있을 수 있다.
    for (const root of this.roots) this.dirty.add(root);
    this.scheduleRefresh(0);
  }

  /** 바뀐 경로 하나를 다시 읽을 목록에 넣는다(뿌리 아래면 그 경로, 뿌리 위면 뿌리). */
  private markChanged(path: string): void {
    this.noteChange(path);
    for (const root of this.roots) {
      if (isAncestorOrSelf(root, path)) this.dirty.add(path);
      else if (isAncestorOrSelf(path, root)) this.dirty.add(root);
    }
  }

  private scheduleRefresh(delay: number): void {
    if (this.disposed || this.dirty.size === 0) return;
    if (!this.firstTimer && this.nextFirstReads().length > 0) {
      this.firstTimer = setTimeout(() => {
        this.firstTimer = null;
        const paths = this.nextFirstReads();
        for (const path of paths) this.dirty.delete(path);
        void this.read("first", paths);
      }, 0);
    }
    if (this.isRefreshing()) return;
    const dueAt = Date.now() + delay;
    if (this.refreshTimer && this.refreshDueAt <= dueAt) return;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshDueAt = dueAt;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      this.refreshDueAt = Infinity;
      if (!this.isRefreshing()) void this.read("refresh", this.takeDirty());
    }, delay);
  }

  /** 다시 읽기는 한 번에 하나만 보낸다. */
  private isRefreshing(): boolean {
    return [...this.batches].some((batch) => batch.lane === "refresh");
  }

  /** 아직 값이 없는 뿌리 중 지금 보내도 되는 것. 앞 읽기가 끝나기를 기다리지 않되, 겹치는 읽기와는 함께 보내지 않는다. */
  private nextFirstReads(): string[] {
    if ([...this.batches].filter((batch) => batch.lane === "first").length >= MAX_FIRST_READS) return [];
    return [...this.dirty].filter((path) => this.roots.includes(path) && !this.loaded.has(path) && !this.isReading(path));
  }

  /**
   * 다시 읽을 경로를 꺼내며 줄인다: 덮이는 경로 제거, 너무 많은 조각은 상위로.
   * 처음 읽기를 기다리는 뿌리와, 다른 줄이 읽는 중인 뿌리의 경로는 dirty 에 그대로 둔다.
   */
  private takeDirty(): string[] {
    const result = new Set<string>();
    const splices = new Map<string, string[]>();
    const paths = [...this.dirty];
    this.dirty.clear();
    const take = (root: string, path: string) => {
      if (!this.loaded.has(root)) {
        // 뿌리째 처음 읽을 차례면 그 아래 조각은 따로 읽지 않아도 된다.
        this.dirty.add(paths.includes(root) ? root : path);
      } else if (this.isReading(root)) this.dirty.add(path);
      else if (path === root) result.add(root);
      else splices.set(root, [...(splices.get(root) ?? []), path]);
    };
    for (const path of paths) {
      const root = this.roots.find((candidate) => isAncestorOrSelf(candidate, path));
      if (root !== undefined) take(root, path);
      else for (const under of this.roots) if (isAncestorOrSelf(path, under)) take(under, under);
    }
    for (const [root, list] of splices) {
      if (result.has(root)) continue;
      for (const path of coarsen(root, list)) result.add(path);
    }
    return [...result];
  }

  private async read(lane: Batch["lane"], paths: string[]): Promise<void> {
    if (this.disposed || paths.length === 0) return;
    const batch: Batch = { seq: this.nextSeq, lane, paths: new Set(paths), left: this.unread(), missed: new Set() };
    this.nextSeq += 1;
    this.batches.add(batch);
    let results: Record<string, unknown> | null = null;
    let failure: Extract<RpcOutcome<unknown>, { ok: false }> | null = null;
    try {
      const outcome = paths.length === 1
        ? await this.transport.get(paths[0]).then((single): RpcOutcome<Record<string, unknown> | null> =>
          single.ok ? { ok: true, data: { [paths[0]]: single.data } } : single)
        : await this.transport.getMany(paths);
      if (outcome.ok) results = outcome.data ?? {};
      // 함수 자체가 거부되면(로그아웃 등) 모든 경로가 거부된 것이다 — Firebase 처럼 구독을 cancel 한다.
      else if (outcome.kind === "denied") results = Object.fromEntries(paths.map((path) => [path, { [DENIED_MARKER]: true }]));
      else failure = outcome;
    } catch (error) {
      failure = { ok: false, kind: "error", message: error instanceof Error ? error.message : String(error), code: "" };
    }
    // 그 사이 로그인 사용자가 바뀌었으면(forgetAccount) 이전 사람의 응답이므로 버린다.
    if (!this.batches.delete(batch) || this.disposed) return;
    if (failure) {
      this.handleRefreshFailure(paths, failure);
      this.drain();
      return;
    }
    this.refreshFailures = 0;
    this.setNetworkOffline(false);
    const touched: string[] = [...paths];
    for (const path of paths) {
      const value = results ? results[path] : null;
      if (isDenied(value)) this.handleDenied(path);
      else this.applyServerData(path, value ?? null);
    }
    touched.push(...this.settleOverlays(batch));
    this.recomputeOverlapping(touched);
    this.drain();
    this.scheduleRefresh(this.refreshDelayMs);
  }

  /**
   * 서버 값에 이미 담긴 내 쓰기를 걷어 내고, 걷어 낸 경로를 돌려준다. 읽기가 두 줄이라 "더 늦은 읽기가 끝났다"만으로는
   * 모자라다 — 그 경로를 읽기가 아직 남았는데 걷으면 옛 값이 잠깐 보인다. 경로마다 둘 중 하나면 걷는다:
   *  - 그 경로에 남은 읽기가 없다.
   *  - 쓰기 뒤에 보낸 읽기가 끝났고, 그 읽기를 보낼 때 이 경로의 읽기가 따로 남아 있지 않았다(계속 바뀌는 경로도 걷힌다).
   */
  private settleOverlays(batch?: Batch): string[] {
    const settled: string[] = [];
    this.overlays = this.overlays.filter((overlay) => {
      if (overlay.state !== "acked") return true;
      overlay.entries = overlay.entries.filter(([path]) => {
        const read = batch !== undefined && overlay.confirmSeq <= batch.seq && !batch.left.some((left) => pathsOverlap(left, path));
        if (!read && this.isStale(path)) return true;
        settled.push(path);
        return false;
      });
      return overlay.entries.length > 0;
    });
    return settled;
  }

  private handleRefreshFailure(paths: string[], failure: Extract<RpcOutcome<unknown>, { ok: false }>): void {
    if (failure.kind === "network") this.setNetworkOffline(true);
    // 처음 읽기가 서버 오류(함수 없음 등)로 실패하면 구독을 오류로 끝낸다 — 화면이 무한히 기다리지 않게.
    // 남긴 값을 보여 준 채 확인에 실패한 경우도 같다 — 확인하지 못한 값을 오류 없이 계속 보이지 않게.
    if (failure.kind === "error" || failure.kind === "invalid") {
      const error = rtdbError("UNKNOWN_ERROR", failure.message || "listen failed");
      const unloaded = paths.filter((path) => this.roots.includes(path) && (!this.loaded.has(path) || this.unverified.has(path)));
      for (const path of unloaded) {
        this.dropHeld(path);
        if (this.unverified.delete(path)) {
          this.loaded.delete(path);
          this.pruneMark(path, false);
        }
        for (const view of [...this.views.values()]) {
          if (!isInfoPath(view.path) && isAncestorOrSelf(path, view.path)) this.cancelView(view, error);
        }
      }
      if (unloaded.length > 0) this.updateRoots();
      paths = paths.filter((path) => !unloaded.includes(path));
    }
    for (const path of paths) this.dirty.add(path);
    if (this.dirty.size === 0) return;
    const attempt = this.refreshFailures;
    this.refreshFailures += 1;
    void this.waitBeforeRetry(attempt).then(() => this.scheduleRefresh(0));
  }

  private applyServerData(path: string, value: unknown): void {
    const node = normalize(value);
    for (const root of this.roots) {
      if (isAncestorOrSelf(root, path)) {
        if (path !== root && !this.loaded.has(root)) return;
        this.serverRoot = setChild(this.serverRoot, path, reconcile(getChild(this.serverRoot, path), node));
        if (path === root) this.markLoaded(root);
        return;
      }
      if (isAncestorOrSelf(path, root)) {
        const sub = getChild(node, relativePath(path, root));
        this.serverRoot = setChild(this.serverRoot, root, reconcile(getChild(this.serverRoot, root), sub));
        this.markLoaded(root);
      }
    }
  }

  private markLoaded(root: string): void {
    this.loaded.add(root);
    for (const seeded of [...this.unverified.keys()]) if (isAncestorOrSelf(root, seeded)) this.unverified.delete(seeded);
    for (const mark of [...this.loaded]) if (mark !== root && isAncestorOrSelf(root, mark)) this.loaded.delete(mark);
  }

  /** 읽기가 거부됐다: 그 위치를 덮는 구독은 Firebase 처럼 cancel 하고, 나머지는 각자 다시 읽는다. */
  private handleDenied(path: string): void {
    this.dropHeld(path);
    for (const view of [...this.views.values()]) {
      if (!isInfoPath(view.path) && isAncestorOrSelf(view.path, path)) this.cancelView(view, listenDeniedError(view.path));
    }
    for (const mark of [...this.loaded]) {
      if (pathsOverlap(mark, path)) {
        this.loaded.delete(mark);
        this.unverified.delete(mark);
        this.pruneMark(mark, false);
      }
    }
    this.updateRoots();
  }

  // ── Realtime 변경 알림 ───────────────────────────────────

  private onRealtimeChange(row: unknown): void {
    if (this.disposed || !row || typeof row !== "object") return;
    const record = row as { id?: unknown; paths?: unknown };
    const id = Number(record.id);
    if (Number.isFinite(id)) {
      // 두 길(postgres_changes·broadcast)로 같은 변경이 오면 처음 것만 처리한다.
      if (this.seenChanges.has(id)) return;
      this.seenChanges.add(id);
      if (this.seenChanges.size > MAX_REMEMBERED_CHANGES) this.seenChanges.delete(this.seenChanges.values().next().value as number);
      if (this.ackedChanges.delete(id)) return;
      this.remember(this.notified, id, this.nextSeq);
    }
    if (Array.isArray(record.paths)) {
      for (const raw of record.paths) if (typeof raw === "string") this.markChanged(normalizePath(raw));
    } else {
      this.clearHeld();
      for (const root of this.roots) this.markChanged(root);
    }
    this.scheduleRefresh(this.refreshDelayMs);
  }

  private remember(map: Map<number, number>, id: number, seq: number): void {
    map.set(id, seq);
    if (map.size > MAX_REMEMBERED_CHANGES) map.delete(map.keys().next().value as number);
  }

  // ── 쓰기 ─────────────────────────────────────────────────

  private applyOverlay(entries: Array<[string, unknown]>): Overlay {
    const now = this.now();
    const resolved = entries.map(([path, value]) => [path, resolveLocally(value, this.visible(path), now)] as [string, Node]);
    const overlay: Overlay = { entries: resolved, state: "pending", confirmSeq: Infinity };
    this.overlays.push(overlay);
    this.recomputeOverlapping(resolved.map(([path]) => path));
    return overlay;
  }

  private dropOverlay(overlay: Overlay): void {
    const index = this.overlays.indexOf(overlay);
    if (index < 0) return;
    this.overlays.splice(index, 1);
    this.recomputeOverlapping(overlay.entries.map(([path]) => path));
  }

  /** 서버가 쓰기를 받아들였다. 다음 새로고침이 그 값을 가져올 때까지 로컬 값을 유지한다(깜빡임 방지). */
  private acknowledge(overlay: Overlay, changeId: number | null): void {
    overlay.state = "acked";
    const paths = overlay.entries.map(([path]) => path);
    for (const path of paths) this.noteChange(path);
    if (!this.roots.some((root) => paths.some((path) => pathsOverlap(root, path)))) {
      this.dropOverlay(overlay);
      return;
    }
    if (changeId !== null && this.notified.has(changeId)) {
      overlay.confirmSeq = this.notified.get(changeId)!;
      this.notified.delete(changeId);
      // 알림이 먼저 와서 그 변경을 이미 읽었으면 남은 읽기가 없다.
      this.recomputeOverlapping(this.settleOverlays());
      return;
    }
    if (changeId !== null) {
      this.ackedChanges.add(changeId);
      if (this.ackedChanges.size > MAX_REMEMBERED_CHANGES) this.ackedChanges.delete(this.ackedChanges.values().next().value as number);
    }
    for (const path of paths) this.markChanged(path);
    overlay.confirmSeq = this.nextSeq;
    this.scheduleRefresh(this.refreshDelayMs);
  }

  private enqueue(item: QueueItem): void {
    this.queue.push(item);
    void this.pump();
  }

  /** 쓰기·트랜잭션을 들어온 순서대로 하나씩 보낸다(Firebase 쓰기 순서 보장). */
  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length > 0 && !this.disposed) {
        try {
          await this.queue[0].run();
        } catch (error) {
          console.error("[rtdb] 쓰기 대기열 처리 중 예외", error);
        }
        this.queue.shift();
      }
    } finally {
      this.pumping = false;
    }
  }

  /** 끊김이면 연결될 때까지(재시도 간격·online·Realtime 재연결) 기다렸다 다시 보낸다. */
  private async untilDelivered<T>(send: () => Promise<RpcOutcome<T>>): Promise<RpcOutcome<T>> {
    for (let attempt = 0; ; attempt += 1) {
      const outcome = await send();
      if (outcome.ok || outcome.kind !== "network" || this.disposed) {
        if (outcome.ok) this.setNetworkOffline(false);
        return outcome;
      }
      this.setNetworkOffline(true);
      await this.waitBeforeRetry(attempt);
    }
  }

  /** set/update/remove 공통. entries 는 루트 기준 [경로, 값]. */
  write(entries: Array<[string, unknown]>): Promise<void> {
    if (entries.length === 0) return Promise.resolve();
    this.start();
    const overlay = this.applyOverlay(entries);
    this.drain();
    const patch: Record<string, unknown> = {};
    for (const [path, value] of entries) patch[path] = toServerJson(value);
    return new Promise<void>((resolve, reject) => {
      this.enqueue({
        run: async () => {
          const outcome = await this.untilDelivered(() => this.transport.update(patch));
          if (outcome.ok) {
            const change = outcome.data?.change;
            const changeId = change === null || change === undefined ? null : Number(change);
            this.acknowledge(overlay, Number.isFinite(changeId) ? changeId : null);
            this.drain();
            resolve();
            return;
          }
          this.dropOverlay(overlay);
          this.drain();
          reject(outcome.kind === "denied" || outcome.kind === "invalid"
            ? writeDeniedError(outcome.message)
            : rtdbError("UNKNOWN_ERROR", outcome.message || "write failed"));
        },
      });
    });
  }

  runTransaction(path: string, updateFn: (current: unknown) => unknown, applyLocally: boolean): Promise<TransactionResult> {
    this.start();
    const reference = new ReferenceImpl(this, path);
    return new Promise<TransactionResult>((resolve, reject) => {
      this.enqueue({
        run: async () => {
          let overlay: Overlay | null = null;
          const fail = (error: Error) => {
            if (overlay) this.dropOverlay(overlay);
            this.drain();
            reject(error);
          };
          try {
            let state = await this.untilDelivered(() => this.transport.getHashed(path));
            for (let tries = 0; ; tries += 1) {
              if (!state.ok) {
                fail(state.kind === "denied" || state.kind === "invalid"
                  ? transactionError("permission_denied", state.message)
                  : rtdbError("UNKNOWN_ERROR", state.message || "transaction failed"));
                return;
              }
              if (tries >= MAX_TRANSACTION_TRIES) {
                fail(transactionError("maxretry"));
                return;
              }
              const current = normalize(state.data?.value ?? null);
              const next = updateFn(nodeToValue(current, false));
              if (next === undefined) {
                if (overlay) this.dropOverlay(overlay);
                this.drain();
                resolve(new TransactionResult(false, new DataSnapshot(current, reference)));
                return;
              }
              validateData("runTransaction", next);
              if (applyLocally) overlay = this.replaceOverlay(overlay, path, next);
              this.drain();
              const hash = state.data?.hash ?? "";
              const cas = await this.untilDelivered(() => this.transport.cas(path, hash, toServerJson(next)));
              if (!cas.ok) {
                state = cas;
                continue;
              }
              if (cas.data?.committed) {
                const committed = normalize(cas.data.value);
                if (overlay) {
                  overlay.entries = [[path, committed]];
                  this.recomputeOverlapping([path]);
                  this.acknowledge(overlay, null);
                } else {
                  this.markChanged(path);
                  this.scheduleRefresh(this.refreshDelayMs);
                }
                this.drain();
                resolve(new TransactionResult(true, new DataSnapshot(committed, reference)));
                return;
              }
              state = { ok: true, data: { value: cas.data?.value ?? null, hash: cas.data?.hash ?? "" } };
            }
          } catch (error) {
            fail(error instanceof Error ? error : new Error(String(error)));
          }
        },
      });
    });
  }

  private replaceOverlay(overlay: Overlay | null, path: string, value: unknown): Overlay {
    if (!overlay) return this.applyOverlay([[path, value]]);
    overlay.entries = [[path, resolveLocally(value, this.visible(path), this.now())]];
    this.recomputeOverlapping([path]);
    return overlay;
  }

  // ── 시험용 들여다보기 ─────────────────────────────────────

  /** @internal 시험: 기다리는 쓰기 수. */
  get _pendingWrites(): number {
    return this.queue.length;
  }

  /** @internal 시험: 현재 뿌리 목록. */
  get _roots(): string[] {
    return [...this.roots];
  }
}
