"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isMobileMode, resolveInitialViewMode, type ViewMode } from "./viewMode";

export type { ViewMode } from "./viewMode";

type ViewModeContextValue = {
  mode: ViewMode;
  isViewportMobile: boolean;
  isMobileView: boolean;
  setMode: (mode: ViewMode) => void;
};

const STORAGE_KEY = "woori-high-view-mode";
const MOBILE_QUERY = "(max-width: 900px)";
const VIEW_MODE_CHANGE_EVENT = "woori-high:view-mode-change";

const ViewModeContext = createContext<ViewModeContextValue | null>(null);

/** 저장된 선택과 화면 폭으로 정하는 첫 모드. 첫 그리기 뒤 mode 상태가 이 값을 따라간다. */
export function savedMode(isViewportMobile: boolean): ViewMode {
  if (typeof window === "undefined") return "desktop";
  return resolveInitialViewMode(window.localStorage.getItem(STORAGE_KEY), isViewportMobile);
}

export function ViewModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ViewMode>("desktop");
  const [isViewportMobile, setViewportMobile] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const apply = () => setViewportMobile(media.matches);
    const frame = window.requestAnimationFrame(() => {
      setModeState(savedMode(media.matches));
      apply();
    });
    const syncStoredMode = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      setModeState(resolveInitialViewMode(event.newValue, media.matches));
    };
    const syncCurrentTabMode = () => {
      setModeState(resolveInitialViewMode(window.localStorage.getItem(STORAGE_KEY), media.matches));
    };
    media.addEventListener("change", apply);
    window.addEventListener("storage", syncStoredMode);
    window.addEventListener(VIEW_MODE_CHANGE_EVENT, syncCurrentTabMode);
    return () => {
      window.cancelAnimationFrame(frame);
      media.removeEventListener("change", apply);
      window.removeEventListener("storage", syncStoredMode);
      window.removeEventListener(VIEW_MODE_CHANGE_EVENT, syncCurrentTabMode);
    };
  }, []);

  const setMode = useCallback((nextMode: ViewMode) => {
    setModeState(nextMode);
    window.localStorage.setItem(STORAGE_KEY, nextMode);
    window.dispatchEvent(new Event(VIEW_MODE_CHANGE_EVENT));
    if (window.parent !== window) {
      try {
        window.parent.dispatchEvent(new Event(VIEW_MODE_CHANGE_EVENT));
      } catch {
        // 같은 출처 프레임이 아니면 현재 프레임의 전환만 유지한다.
      }
    }
  }, []);

  // 한 번 선택한 화면 모드는 브라우저 폭보다 우선한다. 실제 모바일의 최초
  // 접속만 화면 폭을 기본값으로 쓰고, 이후 리사이즈는 선택을 뒤집지 않는다.
  const isMobileView = isMobileMode(mode);

  useEffect(() => {
    document.documentElement.dataset.viewMode = isMobileView ? "mobile" : "desktop";
    document.documentElement.dataset.viewPreview = !isViewportMobile && mode === "mobile" ? "true" : "false";
    return () => {
      delete document.documentElement.dataset.viewMode;
      delete document.documentElement.dataset.viewPreview;
    };
  }, [isMobileView, isViewportMobile, mode]);

  const value = useMemo(
    () => ({ mode, isViewportMobile, isMobileView, setMode }),
    [isMobileView, isViewportMobile, mode, setMode],
  );

  return <ViewModeContext.Provider value={value}>{children}</ViewModeContext.Provider>;
}

export function useViewMode() {
  const context = useContext(ViewModeContext);
  if (!context) throw new Error("useViewMode must be used within ViewModeProvider");
  return context;
}
