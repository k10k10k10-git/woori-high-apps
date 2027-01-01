"use client";

import { createContext, useContext, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

type OverlayShellProps = {
  children: React.ReactNode;
  label: string;
  onClose: () => void;
  panelClassName?: string;
  variant?: "dialog" | "bottom-sheet" | "fullscreen-mobile";
  closeOnBackdrop?: boolean;
};

const FOCUSABLE = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/**
 * 화면을 내리지 않고 숨기는 쪽이 `true`로 감싼다. 창은 document.body로 나가 있어 부모의 `hidden`이
 * 닿지 않는다 — 감싸지 않으면 숨긴 화면의 창이 다른 화면을 덮고 ESC·Tab 키를 가로챈다.
 */
export const OverlayHiddenContext = createContext(false);

export default function OverlayShell({
  children,
  label,
  onClose,
  panelClassName = "",
  variant = "dialog",
  closeOnBackdrop = true,
}: OverlayShellProps) {
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  const labelId = useId();
  const hidden = useContext(OverlayHiddenContext);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (hidden) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const preferred = panel?.querySelector<HTMLElement>("[data-autofocus]");
    (preferred ?? panel)?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
        .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
      if (focusable.length === 0) {
        event.preventDefault();
        panelRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      previousFocus?.focus({ preventScroll: true });
    };
  }, [hidden]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className={`overlay-shell overlay-shell--${variant}`}
      hidden={hidden}
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        tabIndex={-1}
        className={`overlay-shell__panel ${panelClassName}`}
      >
        <span id={labelId} className="sr-only">{label}</span>
        {children}
      </section>
    </div>,
    document.body,
  );
}
