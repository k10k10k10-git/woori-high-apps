/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ auth: { currentUser: null as null | { uid: string; getIdToken: () => Promise<string> } } }));
vi.mock("@/lib/firebase", () => ({ auth: state.auth }));
import { executePraiseCommand, listPraiseWorkspaces, loadPraiseWorkspace, subscribePraiseWorkspace } from "./api";
beforeEach(() => { state.auth.currentUser = { uid: "synthetic-user", getIdToken: vi.fn().mockResolvedValue("synthetic-token") }; });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("찬양 API 인증과 조회 수명", () => {
  it("조회는 bearer/no-store GET만 보내고 mutation은 명령과 operationId를 보낸다", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ workspaces: [], canCreate: true }) }); vi.stubGlobal("fetch", fetcher);
    await listPraiseWorkspaces();
    expect(fetcher).toHaveBeenCalledWith("/api/praise", expect.objectContaining({ cache: "no-store", headers: expect.objectContaining({ Authorization: "Bearer synthetic-token" }) }));
    const command = { type: "attendance.set" as const, meetingId: "meeting-1", personId: "student-1", status: "PRESENT" as const, expectedRevision: 0 };
    await executePraiseCommand("workspace-a", command, "operation-a");
    expect(fetcher).toHaveBeenLastCalledWith("/api/praise/workspace-a", expect.objectContaining({ method: "POST", body: JSON.stringify({ operationId: "operation-a", command }) }));
  });
  it("로그인 없음과 토큰 조회 중 계정 변경은 HTTP 요청을 보내지 않는다", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher); state.auth.currentUser = null;
    await expect(listPraiseWorkspaces()).rejects.toThrow("로그인");
    state.auth.currentUser = { uid: "first", getIdToken: async () => { state.auth.currentUser = { uid: "second", getIdToken: async () => "other" }; return "first-token"; } };
    await expect(loadPraiseWorkspace("workspace-a")).rejects.toThrow("계정이 바뀌었습니다"); expect(fetcher).not.toHaveBeenCalled();
  });
  it("충돌 응답의 구체적인 복구 안내를 전달한다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: "다른 사람이 먼저 수정했습니다.", code: "revision_conflict" }) }));
    await expect(loadPraiseWorkspace("workspace-a")).rejects.toMatchObject({ status: 409, message: "다른 사람이 먼저 수정했습니다.", code: "revision_conflict" });
  });
  it("구독 해제는 진행 중 조회를 취소하고 포커스·타이머 후속 조회를 막는다", async () => {
    vi.useFakeTimers(); let signal: AbortSignal | undefined;
    const fetcher = vi.fn((_path: string, options: RequestInit) => { signal = options.signal ?? undefined; return new Promise(() => {}); }); vi.stubGlobal("fetch", fetcher);
    const callback = vi.fn(); const subscription = subscribePraiseWorkspace("workspace-a", callback, vi.fn());
    await Promise.resolve(); await Promise.resolve(); expect(fetcher).toHaveBeenCalledTimes(1);
    subscription.dispose(); expect(signal?.aborted).toBe(true); window.dispatchEvent(new Event("focus")); await vi.advanceTimersByTimeAsync(30_000);
    expect(fetcher).toHaveBeenCalledTimes(1); expect(callback).not.toHaveBeenCalled();
  });
  it("15초보다 느린 조회도 포커스와 반복 조회가 취소하지 않는다", async () => {
    vi.useFakeTimers();
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<(path: string, options: RequestInit) => Promise<Response>>(
      () => new Promise((resolve) => { finish = resolve; }),
    );
    vi.stubGlobal("fetch", fetcher);
    const view = { meetings: [] }, onData = vi.fn();
    const subscription = subscribePraiseWorkspace("workspace-a", onData, vi.fn());
    await vi.advanceTimersByTimeAsync(16_000);
    window.dispatchEvent(new Event("focus"));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(false);
    finish(new Response(JSON.stringify(view)));
    await vi.advanceTimersByTimeAsync(0);
    expect(onData).toHaveBeenCalledExactlyOnceWith(view);
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    subscription.dispose();
  });
  describe("한 회차를 처음 열 때", () => {
    const first = { partial: true }, full = { meetings: [] };
    function server() {
      const calls: { path: string; signal?: AbortSignal | null; answer: (body: unknown, status?: number) => Promise<void> }[] = [];
      vi.stubGlobal("fetch", vi.fn((path: string, options: RequestInit) => new Promise((resolve, reject) => {
        options.signal?.addEventListener("abort", () => reject(new DOMException("취소", "AbortError")));
        calls.push({ path, signal: options.signal, answer: async (body, status = 200) => { resolve(new Response(JSON.stringify(body), { status })); await vi.advanceTimersByTimeAsync(0); } });
      })));
      return calls;
    }
    beforeEach(() => { vi.useFakeTimers(); });
    const WHOLE = "/api/praise/workspace-a?attendance=m1", LIGHT = `${WHOLE}&first=1`;
    it("가벼운 첫 응답을 그린 뒤에 전체를 읽고, 다시 읽을 때는 전체만 받는다", async () => {
      const calls = server(), onData = vi.fn();
      const subscription = subscribePraiseWorkspace("workspace-a", onData, vi.fn(), "m1");
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.map((call) => call.path)).toEqual([LIGHT]);
      await calls[0].answer(first);
      expect(onData.mock.calls).toEqual([[first]]);
      expect(calls.map((call) => call.path)).toEqual([LIGHT, WHOLE]);
      await calls[1].answer(full);
      expect(onData.mock.calls).toEqual([[first], [full]]);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(calls.slice(2).map((call) => call.path)).toEqual([WHOLE]);
      subscription.dispose();
    });
    it("이미 기록을 보이고 있으면 가벼운 조회 없이 전체만 받는다", async () => {
      const calls = server(), subscription = subscribePraiseWorkspace("workspace-a", vi.fn(), vi.fn(), "m1", true);
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.map((call) => call.path)).toEqual([WHOLE]);
      subscription.dispose();
    });
    it("첫 응답의 실패는 전체 조회의 결과로만 알린다", async () => {
      for (const status of [200, 403]) {
        const calls = server(), onData = vi.fn(), onError = vi.fn();
        const subscription = subscribePraiseWorkspace("workspace-a", onData, onError, "m1");
        await vi.advanceTimersByTimeAsync(0);
        await calls[0].answer({ error: "실패" }, 503);
        expect(onError).not.toHaveBeenCalled();
        await calls[1].answer(full, status);
        expect(onData.mock.calls).toEqual(status === 200 ? [[full]] : []);
        expect(onError).toHaveBeenCalledTimes(status === 200 ? 0 : 1);
        subscription.dispose();
      }
    });
    it("첫 응답을 기다리다 화면을 떠나면 전체를 읽지 않는다", async () => {
      const calls = server(), onData = vi.fn();
      const subscription = subscribePraiseWorkspace("workspace-a", onData, vi.fn(), "m1");
      await vi.advanceTimersByTimeAsync(0);
      subscription.dispose(); await vi.advanceTimersByTimeAsync(30_000);
      expect(calls.map((call) => call.path)).toEqual([LIGHT]);
      expect(onData).not.toHaveBeenCalled();
    });
    it("저장하느라 전체 조회를 멈췄으면 저장이 끝난 뒤 바로 다시 받는다", async () => {
      const calls = server(), onData = vi.fn();
      const subscription = subscribePraiseWorkspace("workspace-a", onData, vi.fn(), "m1");
      await vi.advanceTimersByTimeAsync(0);
      await calls.find((call) => call.path.includes("first=1"))!.answer(first);
      subscription.pause();
      expect(calls.every((call) => call.signal?.aborted)).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      subscription.resume(); await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(3);
      await calls[2].answer(full);
      expect(onData.mock.calls).toEqual([[first], [full]]);
      subscription.pause(); subscription.resume(); await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(3);
      subscription.dispose();
    });
  });
});
