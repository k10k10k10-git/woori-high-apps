"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** 자주 쓰지 않는 단추를 묶는 펼침 메뉴. 바깥을 누르거나 ESC, 항목 선택으로 닫힌다. */
export default function ToolMenu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  /** 이어서 열리는 확인창이 닫힐 때 포커스가 돌아올 자리를 남기려고 이름표에 포커스를 먼저 준다. */
  function dismiss() {
    if (!ref.current?.open) return;
    ref.current.querySelector("summary")?.focus();
    ref.current.open = false;
  }

  return (
    <details ref={ref} className="tool-menu" onKeyDown={(event) => { if (event.key === "Escape" && ref.current?.open) { event.stopPropagation(); dismiss(); } }}>
      <summary>{label}<span className="caret" aria-hidden="true" /></summary>
      <div onClick={(event) => {
        // 항목이 연 창(포털)에서 올라온 클릭은 메뉴 항목이 아니다.
        const target = event.target as HTMLElement;
        if (event.currentTarget.contains(target) && target.closest("button")) dismiss();
      }}>{children}</div>
    </details>
  );
}
