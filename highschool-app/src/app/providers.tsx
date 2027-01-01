"use client";

import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { UIProvider } from "@/context/UIContext";
import ModalScrollManager from "@/components/ModalScrollManager";
import { savedMode, useViewMode, ViewModeProvider } from "@/context/ViewModeContext";
import { DESKTOP_FRAME_NAME, DESKTOP_FRAME_QUERY_KEY, DESKTOP_FRAME_QUERY_VALUE, hasAuthCallback, shouldUseDesktopFrame } from "@/context/viewMode";

const neverChanges = () => () => {};

/** 지금 이 문서가 PC 화면을 안쪽 틀에 맡기는 바깥 창인지. 폰은 첫 그리기 전 mode 가 잠깐 desktop 이라 저장된 값도 함께 본다. */
function isOuterDesktopFrame(): boolean {
  const embedded = window.name === DESKTOP_FRAME_NAME
    || new URLSearchParams(window.location.search).get(DESKTOP_FRAME_QUERY_KEY) === DESKTOP_FRAME_QUERY_VALUE;
  return shouldUseDesktopFrame(savedMode(window.matchMedia("(max-width: 900px)").matches), embedded);
}

/**
 * PC에서는 바깥 창이 안쪽 틀만 보여 주므로 로그인·권한 확인을 안쪽 틀에만 맡긴다.
 * 로그인하고 돌아온 주소(`?code=`)는 바깥 창만 교환하므로 그때는 바깥도 확인한다.
 */
function PortalAuthProvider({ children }: { children: React.ReactNode }) {
  const { mode } = useViewMode();
  const pathname = usePathname();
  const [returnedFromLogin] = useState(() => typeof window !== "undefined" && hasAuthCallback(window.location.search));
  const outerFrame = useSyncExternalStore(neverChanges, isOuterDesktopFrame, () => true);
  const standalone = pathname === "/retreat/apply" || pathname.startsWith("/retreat/apply/");
  return <AuthProvider paused={outerFrame && mode === "desktop" && !standalone && !returnedFromLogin}>{children}</AuthProvider>;
}

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ViewModeProvider>
        <PortalAuthProvider>
          <UIProvider>
            <ModalScrollManager />
            {children}
          </UIProvider>
        </PortalAuthProvider>
      </ViewModeProvider>
    </ThemeProvider>
  );
}
