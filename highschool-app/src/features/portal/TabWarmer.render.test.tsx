/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: {} as Record<string, unknown>, warm: vi.fn(), stop: vi.fn() }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mocks.auth }));
vi.mock("./warmTabSources", () => ({ warmTabSources: mocks.warm }));
import TabWarmer from "./TabWarmer";

const signedIn = (uid: string) => ({ user: { uid }, loading: false, roleError: null, roles: { semester: "pastor", retreat: "none" }, teamMemberships: {} });
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 400)));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("로그인과 역할을 확인하기 전에는 미리 받지 않는다", async () => {
  mocks.auth = { ...signedIn("a"), loading: true };
  render(<TabWarmer />);
  await settle();
  expect(mocks.warm).not.toHaveBeenCalled();
});

it("같은 권한으로 다시 그려도 구독을 유지하고, 계정이 바뀌면 놓고 새로 받는다", async () => {
  mocks.warm.mockReturnValue(mocks.stop);
  mocks.auth = signedIn("a");
  const view = render(<TabWarmer />);
  await settle();
  mocks.auth = signedIn("a");
  view.rerender(<TabWarmer />);
  await settle();
  expect(mocks.warm).toHaveBeenCalledTimes(1);
  expect(mocks.stop).not.toHaveBeenCalled();
  mocks.auth = signedIn("b");
  view.rerender(<TabWarmer />);
  expect(mocks.stop).toHaveBeenCalledTimes(1);
  await settle();
  expect(mocks.warm).toHaveBeenCalledTimes(2);
});
