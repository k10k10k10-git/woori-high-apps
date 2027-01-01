import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MinistryRoles } from "./accessPolicy";

type Sub = { cb: (items: { id: string }[]) => void; onError: () => void; onIds?: (ids: string[]) => void; off: ReturnType<typeof vi.fn> };
const mocks = vi.hoisted(() => ({ semesters: [] as Sub[], retreats: [] as Sub[], teams: [] as string[], archives: [] as string[], periods: [] as string[][], stopped: [] as string[] }));
vi.mock("@/lib/db", () => ({
  subscribeToRetreats: (cb: Sub["cb"], onError: () => void) => { const off = vi.fn(); mocks.retreats.push({ cb, onError, off }); return off; },
  subscribeToAllRetreatPeriods: (ids: string[]) => { mocks.periods.push(ids); return () => mocks.stopped.push(`periods:${ids}`); },
}));
vi.mock("@/features/semester/db", () => ({
  subscribeSemesters: (cb: Sub["cb"], onError: () => void, onIds: Sub["onIds"]) => { const off = vi.fn(); mocks.semesters.push({ cb, onError, onIds, off }); return off; },
  subscribeTeams: (id: string) => { mocks.teams.push(id); return () => mocks.stopped.push(`teams:${id}`); },
  subscribeArchiveLinks: (id: string) => { mocks.archives.push(id); return () => mocks.stopped.push(`archive:${id}`); },
}));
import { warmTabSources } from "./warmTabSources";

const roles = (semester: string, retreat: string) => ({ semester, retreat }) as MinistryRoles;
beforeEach(() => { vi.useFakeTimers(); Object.values(mocks).forEach((list) => { list.length = 0; }); });
afterEach(() => vi.useRealTimers());

it("중앙 운영자는 학기·수련회 목록과 학기별 팀·자료를 미리 받고, 끝나면 모두 놓는다", () => {
  const stop = warmTabSources(roles("superAdmin", "superAdmin"), {});
  mocks.semesters[0].onIds!(["2026-2"]);
  mocks.semesters[0].cb([{ id: "2026-2" }]);
  mocks.retreats[0].cb([{ id: "camp" }]);
  mocks.retreats[0].cb([{ id: "camp" }]);
  expect(mocks.teams).toEqual(["2026-2"]);
  expect(mocks.archives).toEqual(["2026-2"]);
  expect(mocks.periods).toEqual([["camp"]]);
  stop();
  expect(mocks.semesters[0].off).toHaveBeenCalled();
  expect(mocks.retreats[0].off).toHaveBeenCalled();
  expect(mocks.stopped.sort()).toEqual(["archive:2026-2", "periods:camp", "teams:2026-2"]);
});

it("권한이 없으면 아무것도 읽지 않는다", () => {
  warmTabSources(roles("none", "none"), {});
  expect(mocks.semesters).toHaveLength(0);
  expect(mocks.retreats).toHaveLength(0);
});

it("팀원은 맡은 학기의 팀만 받고 다른 학기와 전체 자료 링크는 읽지 않는다", () => {
  warmTabSources(roles("staff", "none"), { media: { role: "staff", active: true, semesters: { "2026-2": true } } });
  mocks.semesters[0].onIds!(["2026-1", "2026-2"]);
  expect(mocks.teams).toEqual(["2026-2"]);
  expect(mocks.archives).toEqual([]);
  expect(mocks.retreats).toHaveLength(0);
});

it("실패한 구독은 바로 놓고 30초 뒤 다시 시도하되 세 번까지만 한다", () => {
  warmTabSources(roles("none", "superAdmin"), {});
  for (let index = 0; index < 3; index += 1) {
    expect(mocks.retreats).toHaveLength(index + 1);
    mocks.retreats[index].onError();
    expect(mocks.retreats[index].off).toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
  }
  expect(mocks.retreats).toHaveLength(3);
});
