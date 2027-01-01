/** @vitest-environment jsdom */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ classes: vi.fn(), staff: vi.fn(), private: vi.fn() }));
vi.mock("@/features/semester/db", () => ({
  subscribeClassesByYear: mock.classes, subscribeStaffByYear: mock.staff, subscribeApplicationsPrivate: mock.private,
}));
import { useApplicantSources } from "./useApplicantSources";

const params = { scope: "2026-2|viewer|0" as string | null, sid: "2026-2", tab: "신청", shown: true, canEdit: false };
const start = (initialProps: typeof params) => {
  for (const subscribe of Object.values(mock)) subscribe.mockReset().mockImplementation(() => () => {});
  return renderHook((props: typeof params) => useApplicantSources(props), { initialProps });
};
const calls = () => [mock.classes, mock.staff, mock.private].map((subscribe) => subscribe.mock.calls.length);
afterEach(cleanup);

it("조회 전용이면 신청에서 명단만 읽고 신청 상세는 읽지 않는다", () => {
  const { result } = start(params);
  expect(calls()).toEqual([1, 1, 0]);
  expect(result.current.privateReady).toBe(false);
});

it("조회 전용이 배치만 열면 아무것도 읽지 않는다", () => {
  start({ ...params, tab: "배치" });
  expect(calls()).toEqual([0, 0, 0]);
});

it("권한을 확인하지 못했으면 편집 가능 표시와 관계없이 읽지 않는다", () => {
  start({ ...params, scope: null, canEdit: true });
  expect(calls()).toEqual([0, 0, 0]);
});

it("화면이 그려지기 전에 스쳐 간 탭은 열어 본 것으로 치지 않는다", () => {
  const { rerender } = start({ ...params, shown: false, canEdit: true });
  rerender({ ...params, tab: "출석", shown: false, canEdit: true });
  rerender({ ...params, tab: "출석", shown: true, canEdit: true });
  const release = mock.private.mock.results.length;
  rerender({ ...params, tab: "커리큘럼", shown: true, canEdit: true });
  expect(mock.private).toHaveBeenCalledTimes(release);
  expect(release).toBe(1);
});

it("떠났던 학기로 돌아와도 해제 전의 값을 재사용하지 않는다", () => {
  const first = { ...params, canEdit: true };
  const hook = start(first);
  hook.unmount();
  for (const subscribe of Object.values(mock)) subscribe.mockReset();
  mock.classes.mockImplementationOnce((_year, receive) => { receive([{ classKey: "1-1-1", students: {} }]); return () => {}; }).mockImplementation(() => () => {});
  mock.staff.mockImplementation(() => () => {});
  mock.private.mockImplementationOnce((_sid, receive) => { receive({ old: { phone: "이전" } }); return () => {}; }).mockImplementation(() => () => {});
  const { result, rerender } = renderHook((props: typeof params) => useApplicantSources(props), { initialProps: first });
  expect(result.current.privateMap).toEqual({ old: { phone: "이전" } });
  rerender({ ...first, sid: "2027-1", scope: "2027-1|viewer|0", tab: "출석" });
  expect(result.current.privateMap).toEqual({});
  rerender(first);
  expect(result.current.classes).toEqual([]);
  expect(result.current.privateMap).toEqual({});
  expect(result.current.privateReady).toBe(false);
});
