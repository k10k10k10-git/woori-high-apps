/** @vitest-environment jsdom */
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const view = vi.hoisted(() => ({ mode: "mobile" as "mobile" | "desktop" }));

// 바깥 App Router는 프레임 안 이동을 모르므로 첫 주소에 머문다(실제 동작과 같다).
vi.mock("next/navigation", () => ({
  usePathname: () => "/library",
  useSearchParams: () => new URLSearchParams("code=login-code&tab=a"),
}));
vi.mock("@/context/ViewModeContext", () => ({ useViewMode: () => ({ mode: view.mode, isViewportMobile: false }) }));
vi.mock("@/app/ConnectivityBanner", () => ({ default: () => null }));
vi.mock("@/features/suggestions/SuggestionResolutionNotifier", () => ({ default: () => null }));
vi.mock("@/features/portal/GlobalPortalHeader", () => ({ default: () => null }));

import PortalViewportShell from "./PortalViewportShell";

const MOBILE = "고등부 통합사이트 모바일 화면";
const DESKTOP = "고등부 통합사이트 PC 화면";

// jsdom은 iframe 문서를 불러오지 않으므로 프레임의 현재 위치를 직접 흉내 낸다.
const frameLocation = { origin: window.location.origin, pathname: "/library", search: "?tab=a", hash: "", replace: vi.fn() };

function shell() {
  return <PortalViewportShell><p>본문</p></PortalViewportShell>;
}

function navigateInsideFrame(pathname: string, search = "") {
  Object.assign(frameLocation, { pathname, search });
  act(() => { vi.advanceTimersByTime(400); });
}

function frameReady() {
  return screen.getByRole("main").getAttribute("data-frame-ready");
}

beforeEach(() => {
  vi.useFakeTimers();
  frameLocation.replace.mockClear();
  Object.assign(frameLocation, { pathname: "/library", search: "?tab=a" });
  window.history.replaceState(null, "", "/library?code=login-code&tab=a");
  vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue({ location: frameLocation } as unknown as Window);
  vi.spyOn(HTMLIFrameElement.prototype, "contentDocument", "get").mockReturnValue({ readyState: "complete" } as Document);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each([
  ["mobile", MOBILE, "/library?tab=a"],
  ["desktop", DESKTOP, "/library?tab=a&__portalFrame=desktop"],
] as const)("%s 프레임은 안에서 이동해도 src를 바꾸지 않아 문서를 다시 불러오지 않는다", (mode, title, firstSrc) => {
  view.mode = mode;
  render(shell());
  const frame = screen.getByTitle(title);
  // 로그인 콜백 값(?code=)은 프레임 주소에 넘기지 않는다.
  expect(frame).toHaveAttribute("src", firstSrc);
  act(() => { vi.advanceTimersByTime(400); });
  expect(frameReady()).toBe("true");

  for (const [pathname, search] of [["/teams", ""], ["/operations", "?tab=b"], ["/library", ""]]) {
    navigateInsideFrame(pathname, search);
    expect(`${window.location.pathname}${window.location.search}`).toBe(`${pathname}${search}`);
    expect(screen.getByTitle(title)).toBe(frame);
    expect(frame).toHaveAttribute("src", firstSrc);
    expect(frameReady()).toBe("true");
  }
  expect(frameLocation.replace).not.toHaveBeenCalled();
});

it("PC·모바일 전환은 방금 보던 화면을 새 프레임으로 연다", () => {
  view.mode = "mobile";
  const { rerender } = render(shell());
  navigateInsideFrame("/teams", "?tab=b");

  view.mode = "desktop";
  rerender(shell());
  expect(screen.queryByTitle(MOBILE)).not.toBeInTheDocument();
  expect(screen.getByTitle(DESKTOP)).toHaveAttribute("src", "/teams?tab=b&__portalFrame=desktop");
  navigateInsideFrame("/operations");

  view.mode = "mobile";
  rerender(shell());
  expect(screen.getByTitle(MOBILE)).toHaveAttribute("src", "/operations");
});
