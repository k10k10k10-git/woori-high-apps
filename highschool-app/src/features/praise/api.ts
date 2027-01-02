import { auth } from "@/lib/firebase";
import type { PraiseCommand, PraiseCreateRequest, PraiseMeta, PraiseRosterLink, PraiseStageVersion, PraiseView } from "./types";

export class PraiseApiError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); this.name = "PraiseApiError"; }
}
export function praiseOperationId(): string { return crypto.randomUUID(); }
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new PraiseApiError("로그인 후 다시 시도해 주세요.", 401);
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw new PraiseApiError("로그인 계정이 바뀌었습니다. 새로고침해 주세요.", 401);
  const response = await fetch(path, { ...options, cache: "no-store", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
  const body = await response.json().catch(() => null);
  if (auth.currentUser?.uid !== user.uid) throw new PraiseApiError("로그인 계정이 바뀌었습니다. 새로고침해 주세요.", 401);
  if (!response.ok) throw new PraiseApiError(typeof body?.error === "string" ? body.error : body?.error?.message || body?.message || "찬양팀 기록을 불러오지 못했습니다. 다시 시도해 주세요.", response.status, body?.code);
  return body as T;
}
export function listPraiseWorkspaces(signal?: AbortSignal) { return request<{ workspaces: PraiseMeta[]; canCreate: boolean }>("/api/praise", { signal }); }
export function createPraiseWorkspace(workspace: PraiseCreateRequest["workspace"], operationId = praiseOperationId()) { return request<{ workspaceId: string }>("/api/praise", { method: "POST", body: JSON.stringify({ operationId, workspace }) }); }
function workspaceViewPath(workspaceId: string, attendanceMeeting?: string) {
  const path = `/api/praise/${encodeURIComponent(workspaceId)}`;
  return attendanceMeeting === undefined ? path : `${path}?${new URLSearchParams({ attendance: attendanceMeeting })}`;
}
export function loadPraiseWorkspace(workspaceId: string, signal?: AbortSignal, attendanceMeeting?: string) { return request<PraiseView>(workspaceViewPath(workspaceId, attendanceMeeting), { signal }); }
/** 등단표·활동 기록 없이 명단과 한 회차만 먼저 받는다(partial). */
function loadPraiseFirstView(workspaceId: string, attendanceMeeting: string, signal: AbortSignal) { return request<PraiseView>(`${workspaceViewPath(workspaceId, attendanceMeeting)}&first=1`, { signal }); }
/** 학생별 과거 등단 기록을 펼쳤을 때만 받는 전체 확정본. */
export function loadPraiseStageHistory(workspaceId: string, signal?: AbortSignal) { return request<{ stages: PraiseStageVersion[] }>(`/api/praise/${encodeURIComponent(workspaceId)}/stages`, { signal }); }
export function listPraiseAccounts(workspaceId: string, signal?: AbortSignal) { return request<{ accounts: { uid: string; name: string; roleLabel: string; email?: string }[] }>(`/api/praise/${encodeURIComponent(workspaceId)}/accounts`, { signal }); }
export function listPraiseReferences(workspaceId: string, signal?: AbortSignal) { return request<{ semesters: { id: string; title: string; startDate?: string; endDate?: string; teams: { id: string; name: string }[] }[] }>(`/api/praise/${encodeURIComponent(workspaceId)}/references`, { signal }); }
export function listPraiseCreateReferences(signal?: AbortSignal) { return request<{ semesters: { id: string; title: string; startDate?: string; endDate?: string; teams: { id: string; name: string }[] }[] }>("/api/praise/references", { signal }); }
export function listPraiseRoster(workspaceId: string, signal?: AbortSignal) { return request<{ people: { applicationKey: string; kind: "STUDENT" | "STAFF"; name: string; grade: number; department: "FIRST" | "SECOND"; rosterLink: PraiseRosterLink }[]; semesterHref: string | null }>(`/api/praise/${encodeURIComponent(workspaceId)}/roster`, { signal }); }
export function executePraiseCommand(workspaceId: string, command: PraiseCommand, operationId = praiseOperationId(), attendanceMeeting?: string) { return request<{ view: PraiseView; logPending: boolean }>(workspaceViewPath(workspaceId, attendanceMeeting), { method: "POST", body: JSON.stringify({ operationId, command }) }); }

/** hasData: 이 회차를 담은 기록을 이미 보이고 있으면 가벼운 첫 조회를 건너뛴다.
 * 조회만 수행한다. 숨긴 탭에서는 멈추고, 해제·수정 시 진행 중 조회를 취소한다. */
export function subscribePraiseWorkspace(workspaceId: string, onData: (view: PraiseView) => void, onError: (error: Error) => void, attendanceMeeting?: string, hasData = false) {
  let controller: AbortController | null = null;
  let disposed = false;
  let paused = false;
  let sequence = 0;
  let firstAsked = hasData || attendanceMeeting === undefined;
  let complete = false;
  const refresh = async () => {
    if (disposed || paused || controller || document.visibilityState === "hidden") return;
    const current = new AbortController();
    controller = current;
    const requestSequence = ++sequence;
    try {
      if (!firstAsked) {
        firstAsked = true;
        // 전체 조회와 동시에 보내면 DB에서 서로 느려진다(운영 실측). 먼저 받아 그린 뒤 전체를 읽고, 실패는 전체 조회가 알린다.
        const first = await loadPraiseFirstView(workspaceId, attendanceMeeting!, current.signal).catch(() => null);
        if (disposed || paused || requestSequence !== sequence) return;
        if (first) onData(first);
      }
      const view = await loadPraiseWorkspace(workspaceId, current.signal, attendanceMeeting);
      if (!disposed && !paused && requestSequence === sequence) { complete = true; onData(view); }
    } catch (error) {
      if (!disposed && !paused && requestSequence === sequence && !(error instanceof Error && error.name === "AbortError")) {
        if (error instanceof PraiseApiError && error.code === "server_not_configured") paused = true;
        onError(error instanceof Error ? error : new Error("기록을 불러오지 못했습니다."));
      }
    } finally { if (controller === current) controller = null; }
  };
  const onFocus = () => { void refresh(); };
  const timer = setInterval(onFocus, 15_000);
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onFocus);
  void refresh();
  return {
    refresh,
    pause() { paused = true; sequence++; controller?.abort(); controller = null; },
    // 저장하느라 첫 전체 조회를 멈췄으면 이어서 받는다. 등단표·활동 기록이 비어 있는 채로 두지 않는다.
    resume() { paused = false; if (!complete) void refresh(); },
    dispose() { disposed = true; sequence++; controller?.abort(); clearInterval(timer); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); },
  };
}
