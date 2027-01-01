"use client";

import { useEffect } from "react";

/**
 * 두 손가락 손짓이 '가운데 누르기'가 되지 않게 한다(우리틴즈 src/lib/pinchTap.ts와 같은 방법).
 * 아이폰은 확대가 막힌 두 손가락 손짓을 가운데를 ⌘와 함께 한 번 누른 것으로 바꾼다. 그대로 두면
 * 화면을 벌리기만 해도 성별·부서가 선택되거나 자판이 뜬다. 아이폰이 만든 그 누르기만 버린다.
 */
export function ignorePinchTap(target: EventTarget): () => void {
  let fingers = 0;
  let at = 0;
  const start = (event: Event) => { fingers = (event as TouchEvent).touches.length; at = event.timeStamp; };
  const tap = (event: Event) => {
    // 3초: 누르기 없이 끝난 손짓이 한참 뒤의 ⌘+누르기를 버리지 않게 한다.
    if (fingers < 2 || !(event as MouseEvent).metaKey || event.timeStamp - at > 3000) return;
    if (event.type === "click") fingers = 0;
    event.preventDefault();
    event.stopPropagation();
  };
  target.addEventListener("touchstart", start, { capture: true, passive: true });
  target.addEventListener("mousedown", tap, { capture: true });
  target.addEventListener("click", tap, { capture: true });
  return () => {
    target.removeEventListener("touchstart", start, { capture: true });
    target.removeEventListener("mousedown", tap, { capture: true });
    target.removeEventListener("click", tap, { capture: true });
  };
}

export default function PinchTapGuard() {
  useEffect(() => ignorePinchTap(window), []);
  return null;
}
