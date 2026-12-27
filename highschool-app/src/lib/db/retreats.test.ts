import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), sequence: 0 }));
vi.mock("@/lib/rtdb", () => ({
  ref: (_db: unknown, path = "") => path,
  get: mocks.get,
  push: (path: string) => ({ key: `new-${++mocks.sequence}`, parent: path }),
}));
vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("@/features/activityLog/write", () => ({ auditedUpdate: mocks.update }));

import { createRetreat } from "./retreats";
import { saveRetreatApplicationForm } from "./private";

const retreat = { name: "새 수련회", year: 2027, sheetId: "", sheetGid: "", createdAt: 1, groupCount: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.sequence = 0;
});

it("새 수련회와 비공개 보험 설정을 한 번에 저장한다", async () => {
  await expect(createRetreat(retreat)).resolves.toBe("new-1");
  expect(mocks.get).not.toHaveBeenCalled();
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith("", {
    "retreats/new-1": retreat,
    "retreatsPrivate/new-1/insuranceNumberEnabled": true,
  });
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
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith("", {
    "retreatsPrivate/new-1/insuranceNumberEnabled": true,
    "retreats/new-1": { ...retreat, iguard: {
      schedule: { "new-2": { day: 1, start: "08:30", label: "등록", source: "cloned" } },
      segments: { "new-3": { blockId: "new-2", order: 0, label: "입장", source: "cloned" } },
      posts: { "new-4": { name: "입구", source: "cloned" } },
      movements: { "new-3__new-4__tbd1": { segmentId: "new-3", blockId: "new-2", postId: "new-4", staffId: null, slot: 1, source: "cloned" } },
      seating: { "new-5": { label: "좌석", day: 1, order: 0, zones: [{ name: "A", groupIds: [] }], source: "cloned" } },
      meals: { "new-6": { label: "점심", day: 1, slot: 1, entries: [], source: "cloned" } },
      guide: ["현장 안내"],
    } },
  });
});

it("원본에 복제할 구조가 없으면 수련회를 저장하지 않는다", async () => {
  mocks.get.mockResolvedValue({ exists: () => true, val: () => ({ staff: { one: {} } }) });

  await expect(createRetreat(retreat, "old")).rejects.toThrow("원본에 복제 가능한 이가드 구조가 없습니다.");
  expect(mocks.update).not.toHaveBeenCalled();
});

it.each([true, null])("수련회의 보험 번호 설정이 %s일 때 새 신청서에 해당 설정을 적용한다", async (enabled) => {
  mocks.get.mockResolvedValue({ val: () => enabled });
  const details = {
    retreatName: "가상 수련회", title: "가상 신청서", titleAccent: "", titleAccentColor: "#006451",
    scripture: "가상 성구", dates: "2027-07-23~2027-07-25", venue: "가상 장소",
    address: "가상 주소", firstRegistrationDeadline: "2027-07-10", firstRegistrationFee: "75000",
    secondRegistrationDeadline: "2027-07-20", secondRegistrationFee: "80000", paymentAccount: "가상 계좌",
  };
  await saveRetreatApplicationForm("sample", "form", details);
  expect(mocks.get).toHaveBeenCalledExactlyOnceWith("retreatsPrivate/sample/insuranceNumberEnabled");
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith("retreatsPrivate/sample/applicationForms/form", {
    ...details,
    createdAt: expect.any(Number),
    open: true,
    ...(enabled ? { insuranceNumberEnabled: true } : {}),
  });
});
