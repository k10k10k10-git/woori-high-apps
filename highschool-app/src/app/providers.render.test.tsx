/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ paused: [] as boolean[], path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.path }));
vi.mock("@/context/AuthContext", () => ({
  AuthProvider: ({ paused, children }: { paused?: boolean; children: React.ReactNode }) => { mocks.paused.push(!!paused); return children; },
}));
vi.mock("@/context/ThemeContext", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/context/UIContext", () => ({ UIProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/ModalScrollManager", () => ({ default: () => null }));
import { DESKTOP_FRAME_NAME } from "@/context/viewMode";
import Providers from "./providers";

async function open(address: string, { phone = false, frame = false } = {}) {
  mocks.path = address.split("?")[0];
  window.history.replaceState(null, "", address);
  window.name = frame ? DESKTOP_FRAME_NAME : "";
  vi.stubGlobal("matchMedia", () => ({ matches: phone, addEventListener: () => {}, removeEventListener: () => {} }));
  render(<Providers>화면</Providers>);
  await act(() => new Promise((done) => setTimeout(done, 40))); // 저장된 모드는 첫 프레임 뒤에 적용된다.
  return mocks.paused;
}
beforeEach(() => { mocks.paused = []; localStorage.clear(); });
afterEach(() => { cleanup(); window.name = ""; vi.unstubAllGlobals(); });

it("PC 바깥 틀은 로그인 확인을 안쪽 틀에 맡긴다", async () => {
  expect(new Set(await open("/events"))).toEqual(new Set([true]));
});
it("안쪽 틀·폰·신청서는 첫 그리기부터 멈추지 않는다", async () => {
  expect(await open("/events", { frame: true })).not.toContain(true);
  cleanup(); mocks.paused = [];
  expect(await open("/events", { phone: true })).not.toContain(true);
  cleanup(); mocks.paused = [];
  expect(await open("/retreat/apply/x")).not.toContain(true);
});
it("로그인하고 돌아온 바깥 창은 직접 확인한다", async () => {
  expect(await open("/?code=abc")).not.toContain(true);
});
it("PC에서 모바일 보기로 바꾸면 바로 확인을 시작한다", async () => {
  await open("/events");
  act(() => { localStorage.setItem("woori-high-view-mode", "mobile"); window.dispatchEvent(new Event("woori-high:view-mode-change")); });
  expect(mocks.paused.at(-1)).toBe(false);
});
