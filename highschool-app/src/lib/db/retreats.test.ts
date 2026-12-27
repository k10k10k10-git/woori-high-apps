import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), update: vi.fn(), sequence: 0 }));
vi.mock("@/lib/rtdb", () => ({
  ref: (_db: unknown, path: string) => path,
  get: mocks.get,
  push: (path: string) => ({ key: `new-${++mocks.sequence}`, parent: path }),
}));
vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("@/features/activityLog/write", () => ({ auditedSet: mocks.set, auditedUpdate: mocks.update }));

import { createRetreat, saveRetreatResponseSheet } from "./retreats";

const retreat = { name: "새 수련회", year: 2027, sheetId: "", sheetGid: "", createdAt: 1, groupCount: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.sequence = 0;
});

it("원본을 고르지 않으면 빈 수련회를 한 번 저장한다", async () => {
  await expect(createRetreat(retreat)).resolves.toBe("new-1");
  expect(mocks.get).not.toHaveBeenCalled();
  expect(mocks.set).toHaveBeenCalledExactlyOnceWith({ key: "new-1", parent: "retreats" }, retreat);
});

it("새 수련회와 다시 연결한 이가드 구조를 한 번에 저장한다", async () => {
  mocks.get.mockResolvedValue({ exists: () => true, val: () => ({
    schedule: { block: { day: 1, start: "08:30", label: "등록", owner: "이전 담당", notice: "이전 메모" } },
    segments: { segment: { blockId: "block", order: 0, label: "입장" } },
    posts: { post: { name: "입구" } },
    movements: { movement: { segmentId: "segment", blockId: "block", postId: "post", staffId: "old-staff" } },
    seating: { seat: { label: "좌석", day: 1, order: 0, zones: [{ name: "A", groupIds: ["old-group"] }] } },
    meals: { meal: { label: "점심", day: 1, slot: 1, entries: [{ groupId: "old-group" }] } },
    guide: ["현장 안내"], staff: { "old-staff": {} }, accessLock: { enabled: true },
  }) });

  await expect(createRetreat(retreat, "old")).resolves.toBe("new-1");
  expect(mocks.get).toHaveBeenCalledExactlyOnceWith("retreats/old/iguard");
  expect(mocks.set).toHaveBeenCalledExactlyOnceWith({ key: "new-1", parent: "retreats" }, {
    ...retreat,
    iguard: {
      schedule: { "new-2": { day: 1, start: "08:30", label: "등록", source: "cloned" } },
      segments: { "new-3": { blockId: "new-2", order: 0, label: "입장", source: "cloned" } },
      posts: { "new-4": { name: "입구", source: "cloned" } },
      movements: { "new-3__new-4__tbd1": { segmentId: "new-3", blockId: "new-2", postId: "new-4", staffId: null, slot: 1, source: "cloned" } },
      seating: { "new-5": { label: "좌석", day: 1, order: 0, zones: [{ name: "A", groupIds: [] }], source: "cloned" } },
      meals: { "new-6": { label: "점심", day: 1, slot: 1, entries: [], source: "cloned" } },
      guide: ["현장 안내"],
    },
  });
});

it("원본에 복제할 구조가 없으면 수련회를 저장하지 않는다", async () => {
  mocks.get.mockResolvedValue({ exists: () => true, val: () => ({ staff: { one: {} } }) });

  await expect(createRetreat(retreat, "old")).rejects.toThrow("원본에 복제 가능한 이가드 구조가 없습니다.");
  expect(mocks.set).not.toHaveBeenCalled();
});

it("같은 수련회의 보관되지 않은 신청서만 연결하고 기존 시트 설정과 함께 저장한다", async () => {
  const formId = "348714d2-ebfb-454c-b641-5f80ffe68fde";
  const form = {
    title: "가상 수련회", scripture: "성구", dates: "2026-12-24", venue: "장소", address: "주소", paymentAccount: "계좌",
    paymentSchedule: "입금 일정", open: false,
  };
  const settings = { name: "새 수련회", sheetId: "legacy", sheetGid: "0" };
  mocks.get.mockResolvedValueOnce({ val: () => ({ ...form, deleted: true }) }).mockResolvedValueOnce({ val: () => form });
  await expect(saveRetreatResponseSheet("sample", settings, formId)).rejects.toThrow("연결할 수 있는 신청서");
  expect(mocks.update).not.toHaveBeenCalled();
  await saveRetreatResponseSheet("sample", settings, formId);
  expect(mocks.get).toHaveBeenLastCalledWith(`retreatsPrivate/sample/applicationForms/${formId}`);
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith(undefined, {
    "retreats/sample/name": "새 수련회",
    "retreats/sample/sheetId": "legacy",
    "retreats/sample/sheetGid": "0",
    "retreatsPrivate/sample/applicationResponseSheetId": formId,
  });
});
