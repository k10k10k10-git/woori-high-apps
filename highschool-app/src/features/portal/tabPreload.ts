import { useEffect } from "react";

export type TabLoader = () => Promise<unknown>;

/**
 * 탭 코드 미리 받기 — 누르기 전에 `import()`만 먼저 부른다. 화면을 만들거나 자료를 읽지 않는다.
 *
 * 한 번 받은 코드는 번들러가 기억하므로 여러 번 불러도 다시 받지 않는다. 실패는 조용히 넘기고
 * 여기서도 기억하지 않는다 — 다음에 가리키거나 실제로 누를 때 다시 받는다.
 */
export function preloadTab(load: TabLoader | undefined) {
  load?.().catch(() => {});
}

/** 탭 단추에 펼쳐 넣는다. 열 권한이 없는 탭은 `undefined`를 넘겨 받지 않는다. */
export function tabPreloadHandlers(load: TabLoader | undefined) {
  const preload = () => preloadTab(load);
  return { onPointerEnter: preload, onFocus: preload, onTouchStart: preload };
}

function savesData(): boolean {
  return !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
}

/** 사파리에는 requestIdleCallback이 없어 첫 화면이 자리 잡을 시간만큼 기다린다. */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(run);
    return () => window.cancelIdleCallback(handle);
  }
  const timer = window.setTimeout(run, 1000);
  return () => window.clearTimeout(timer);
}

/**
 * 첫 탭이 뜬 뒤 한가할 때 지금 보이는 그룹의 탭을 하나씩 받는다.
 * 아직 준비가 안 됐으면 `null`을 넘긴다. 목록은 부르는 쪽에서 `useMemo`로 고정한다.
 */
export function useIdleTabPreload(loaders: readonly (TabLoader | undefined)[] | null) {
  useEffect(() => {
    if (!loaders || savesData()) return;
    const queue = loaders.filter(load => load !== undefined);
    let stopped = false;
    let cancel = () => {};
    const next = () => {
      const load = queue.shift();
      if (stopped || !load) return;
      cancel = whenIdle(() => { void load().catch(() => {}).then(next); });
    };
    next();
    return () => { stopped = true; cancel(); };
  }, [loaders]);
}
