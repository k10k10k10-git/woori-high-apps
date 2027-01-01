/** @vitest-environment jsdom */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { preloadTab, useIdleTabPreload, type TabLoader } from "./tabPreload";

let idle: (() => void)[];
async function runIdle() {
  idle.shift()?.();
  await new Promise(resolve => setTimeout(resolve, 0));
}

beforeEach(() => {
  idle = [];
  vi.stubGlobal("requestIdleCallback", (run: () => void) => idle.push(run));
  vi.stubGlobal("cancelIdleCallback", () => { idle = []; });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "connection");
});

it("미리 받기 실패는 조용히 넘기고 다음에는 다시 받는다", async () => {
  const load = vi.fn<TabLoader>().mockRejectedValueOnce(new Error("ChunkLoadError")).mockResolvedValue({});
  // 삼키지 않으면 vitest가 처리되지 않은 거절로 이 파일을 실패시킨다.
  preloadTab(load);
  await new Promise(resolve => setTimeout(resolve, 0));
  preloadTab(load);
  expect(load).toHaveBeenCalledTimes(2);
  expect(() => preloadTab(undefined)).not.toThrow();
});

it("한가할 때 하나씩 받고, 하나가 실패해도 다음 탭으로 넘어간다", async () => {
  const first = vi.fn<TabLoader>().mockRejectedValue(new Error("offline"));
  const second = vi.fn<TabLoader>().mockResolvedValue({});
  const loaders = [undefined, first, second];
  renderHook(() => useIdleTabPreload(loaders));
  expect(first).not.toHaveBeenCalled();
  await runIdle();
  expect(first).toHaveBeenCalledOnce();
  expect(second).not.toHaveBeenCalled();
  await runIdle();
  expect(second).toHaveBeenCalledOnce();
  expect(idle).toHaveLength(0);
});

it("준비 전에는 받지 않고, 화면을 떠나면 남은 탭을 받지 않는다", async () => {
  const first = vi.fn<TabLoader>().mockResolvedValue({});
  const second = vi.fn<TabLoader>().mockResolvedValue({});
  const loaders = [first, second];
  const view = renderHook(({ ready }) => useIdleTabPreload(ready ? loaders : null), { initialProps: { ready: false } });
  expect(idle).toHaveLength(0);
  view.rerender({ ready: true });
  await runIdle();
  view.unmount();
  await runIdle();
  expect(first).toHaveBeenCalledOnce();
  expect(second).not.toHaveBeenCalled();
});

it("데이터 절약 모드에서는 한가할 때 받지 않는다", () => {
  Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
  const loaders = [vi.fn<TabLoader>().mockResolvedValue({})];
  renderHook(() => useIdleTabPreload(loaders));
  expect(idle).toHaveLength(0);
});

it("requestIdleCallback이 없는 사파리에서는 잠시 기다렸다가 받는다", () => {
  vi.stubGlobal("requestIdleCallback", undefined);
  vi.useFakeTimers();
  try {
    const load = vi.fn<TabLoader>().mockResolvedValue({});
    const loaders = [load];
    renderHook(() => useIdleTabPreload(loaders));
    vi.advanceTimersByTime(999);
    expect(load).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(load).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
