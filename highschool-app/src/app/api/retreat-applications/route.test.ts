import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applicationDraft } from "@/features/retreatApplication/application";
import { formFields } from "@/features/retreatApplication/forms";

vi.mock("server-only", () => ({}));
const storage = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/features/praise/server/supabaseAdmin", () => ({
  getPraiseAdmin: () => ({
    database: {
      async get(path: string) { return storage.get(path) ?? null; },
      async transaction(path: string, update: (previous: unknown) => unknown) {
        const next = update(storage.get(path) ?? null);
        if (next === undefined) return { committed: false, value: storage.get(path) };
        storage.set(path, next);
        return { committed: true, value: next };
      },
    },
  }),
}));

import { POST } from "./route";
import { getPublishedForm } from "@/features/retreatApplication/settings";

const id = "348714d2-ebfb-454c-b641-5f80ffe68fde";
const formId = "1da65b73-de74-470d-8122-be84e854ad6f";
const otherFormId = "4ccc2df2-a5dc-4121-a4da-e4b1dbf83128";
const formPath = `retreatsPrivate/sample/applicationForms/${formId}`;
const responsePath = `retreatsPrivate/sample/applicationResponses/${formId}/${id}`;
const form = {
  ...Object.fromEntries(formFields.map(field => [field.key, "예시 " + field.label])),
  open: true,
};
const answers = {
  ...applicationDraft, name: "예시학생", gender: "여", part: "1", grade: "3", classNo: "11",
  studentPhone: "없음", guardianPhone: "01000000000", insurance: "no", consent: true,
};

function submit(payload: Record<string, unknown> = answers, origin = "https://app.example", target = formId) {
  return POST(new Request("https://app.example/api/retreat-applications", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ id, answers: payload, retreatId: "sample", formId: target }),
  }));
}

describe("온라인 수련회 신청 접수", () => {
  beforeEach(() => {
    storage.clear();
    storage.set(formPath, form);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T09:00:00+09:00"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("마감했거나 존재하지 않는 신청서의 응답을 거부한다", async () => {
    storage.set(formPath, { ...form, open: false });
    expect((await submit()).status).toBe(403);
    expect((await submit(answers, "https://app.example", otherFormId)).status).toBe(403);
    expect(storage.size).toBe(1);
  });

  it("삭제한 신청서는 공개 조회와 신규 접수를 막고 이미 접수한 응답을 보존한다", async () => {
    expect((await submit()).status).toBe(201);
    const originalResponse = storage.get(responsePath);
    storage.set(formPath, { ...form, deleted: true });
    expect(await getPublishedForm("sample", formId)).toBeNull();
    expect((await submit()).status).toBe(403);
    expect(storage.get(responsePath)).toBe(originalResponse);
  });

  it("기존 단일 입금 일정이 남아 있는 신청서도 응답을 받는다", async () => {
    storage.set(formPath, {
      ...form, firstRegistrationPeriod: undefined, secondRegistrationPeriod: undefined, paymentSchedule: "1월 30일까지",
    });
    expect((await submit()).status).toBe(201);
  });

  it("새 신청서에 두 번째 등록기간이 빠지면 응답을 받지 않는다", async () => {
    storage.set(formPath, { ...form, secondRegistrationPeriod: "" });
    expect((await submit()).status).toBe(403);
  });

  it.each(["yes", "no"])("보험 선택이 %s일 때 비공개 응답 한 건만 저장하고 재시도를 기존 접수로 반환한다", async (insurance) => {
    const submitted = { ...answers, insurance };
    const first = await submit(submitted);
    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({ receipt: "348714D2" });
    expect(first.headers.get("cache-control")).toContain("no-store");
    expect((await submit({ ...submitted, guardianPhone: "010-0000-0000" })).status).toBe(200);
    expect((await submit({ ...submitted, name: "다른학생" })).status).toBe(409);
    expect([...storage.keys()]).toEqual([formPath, responsePath]);
    expect(storage.get(responsePath)).toMatchObject({ name: "예시학생", guardianPhone: "010-0000-0000", insurance });
  });

  it("같은 접수 ID를 다른 신청서에 사용해도 응답을 서로 섞지 않는다", async () => {
    storage.set(`retreatsPrivate/sample/applicationForms/${otherFormId}`, form);
    expect((await submit()).status).toBe(201);
    expect((await submit({ ...answers, name: "다른학생" }, "https://app.example", otherFormId)).status).toBe(201);
    expect(storage.get(responsePath)).toMatchObject({ name: "예시학생" });
    expect(storage.get(`retreatsPrivate/sample/applicationResponses/${otherFormId}/${id}`)).toMatchObject({ name: "다른학생" });
  });

  it("반 편성, 보험 선택, 개인정보 입력 제한을 서버에서도 검사한다", async () => {
    for (const [payload, field] of [
      [{ ...answers, part: "2" }, "classNo"],
      [{ ...answers, insurance: "" }, "insurance"],
      [{ ...answers, consent: false }, "consent"],
      [{ ...answers, notes: "예시 000000-0000000" }, "notes"],
    ] as const) {
      const response = await submit(payload);
      expect(response.status).toBe(400);
      expect((await response.json()).errors[field]).toEqual(expect.any(String));
    }
    expect((await submit({ ...answers, insurance: "yes", residentNumber: "000000-0000000" })).status).toBe(400);
    expect(storage.size).toBe(1);
  });

  it("다른 출처와 과도하게 큰 요청을 거부한다", async () => {
    expect((await submit(answers, "https://other.example")).status).toBe(403);
    expect((await submit({ ...answers, notes: "가".repeat(4000) })).status).toBe(413);
    expect(storage.size).toBe(1);
  });
});
