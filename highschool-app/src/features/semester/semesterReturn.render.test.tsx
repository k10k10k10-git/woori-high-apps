/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DataSnapshot } from "@/lib/rtdb";

const mocks = vi.hoisted(() => ({
  onValue: vi.fn(), fetch: vi.fn(), notify: new Set<() => void>(),
  user: { uid: "pastor", getIdToken: async () => "test-token" } as { uid: string; getIdToken: () => Promise<string> } | null,
}));
vi.mock("@/lib/rtdb", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/rtdb")>(), ref: (_db: unknown, path: string) => path, onValue: mocks.onValue,
}));
vi.mock("@/lib/firebase", () => ({ db: {}, auth: { get currentUser() { return mocks.user; } } }));
vi.mock("@/lib/supabaseAuth", () => ({
  onAuthStateChanged: (_auth: unknown, next: () => void) => { mocks.notify.add(next); return () => { mocks.notify.delete(next); }; },
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: mocks.user, loading: false, roleError: false, roles: { semester: "pastor", retreat: "pastor" }, teamMemberships: {} }),
}));
import TrainingHome from "@/features/training/TrainingHome";

const LOADING = "훈련 학기를 불러오는 중입니다…";
const meta = { title: "2026년 2학기", createdAt: "2026-08-01", startDate: "2026-08-29", endDate: "2026-11-07" };
let deliver: ((snapshot: DataSnapshot) => void) | undefined;
const settle = () => act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); });
const signIn = (uid: string | null) => { mocks.user = uid ? { uid, getIdToken: async () => "test-token" } : null; [...mocks.notify].forEach((notify) => notify()); };

beforeEach(() => {
  vi.clearAllMocks(); deliver = undefined; signIn("pastor");
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ids: ["2026-2"] }) });
  mocks.onValue.mockImplementation((_path: string, callback: typeof deliver) => { deliver = callback; return () => {}; });
});
afterEach(() => { cleanup(); signIn(null); vi.unstubAllGlobals(); });

async function visitOnce() {
  render(<TrainingHome />);
  expect(screen.getByText(LOADING)).toBeInTheDocument();
  await settle();
  act(() => deliver!({ val: () => meta } as DataSnapshot));
  expect(screen.getAllByText("2026년 2학기").length).toBeGreaterThan(0);
  cleanup();
}

it("다른 메뉴에 갔다 돌아오면 다시 읽는 동안에도 로딩 대신 받은 학기를 보여준다", async () => {
  await visitOnce();
  mocks.fetch.mockReturnValue(new Promise(() => {}));
  render(<TrainingHome />);
  expect(screen.queryByText(LOADING)).not.toBeInTheDocument();
  expect(screen.getAllByText("2026년 2학기").length).toBeGreaterThan(0);
});

it("그 사이 계정이 바뀌면 이전 사람의 학기를 보여주지 않고 처음부터 읽는다", async () => {
  await visitOnce();
  signIn("other");
  render(<TrainingHome />);
  expect(screen.getByText(LOADING)).toBeInTheDocument();
  expect(screen.queryByText("2026년 2학기")).not.toBeInTheDocument();
});
