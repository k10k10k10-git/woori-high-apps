import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applicationDraft } from "@/features/retreatApplication/application";
import { eventFields, paymentAccountField } from "@/features/retreatApplication/forms";
import { decryptInsuranceNumber, encryptInsuranceNumber, readInsurancePrivateKey } from "@/features/retreatApplication/insuranceCrypto";
import { insuranceSettings } from "@/features/retreatApplication/insuranceSettings";

vi.mock("server-only", () => ({}));
const storage = vi.hoisted(() => new Map<string, unknown>());
const authenticate = vi.hoisted(() => vi.fn());
vi.mock("@/features/praise/server/httpAuth", () => ({ authenticatePraiseRequest: authenticate }));
vi.mock("@/features/praise/server/supabaseAdmin", () => ({
  PraiseRequestError: class extends Error {},
  getPraiseAdmin: () => ({
    database: {
      async get(path: string) {
        if (storage.has(path)) return storage.get(path);
        const prefix = `${path}/`;
        const children = [...storage].flatMap(([key, value]) =>
          key.startsWith(prefix) && !key.slice(prefix.length).includes("/") ? [[key.slice(prefix.length), value]] : []);
        return children.length ? Object.fromEntries(children) : null;
      },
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
import { GET as exportPermission, POST as exportInsurance } from "./insurance-export/route";
import { getPublishedForm } from "@/features/retreatApplication/settings";

const id = "348714d2-ebfb-454c-b641-5f80ffe68fde";
const formId = "1da65b73-de74-470d-8122-be84e854ad6f";
const otherFormId = "4ccc2df2-a5dc-4121-a4da-e4b1dbf83128";
const formPath = `retreatsPrivate/sample/applicationForms/${formId}`;
const responsePath = `retreatsPrivate/sample/applicationResponses/${formId}/${id}`;
const commonForm = {
  ...Object.fromEntries([...eventFields, paymentAccountField].map(field => [field.key, "예시 " + field.label])),
  open: true,
};
const form = {
  ...commonForm, firstRegistrationDeadline: "2026-07-05", firstRegistrationFee: "75000",
  secondRegistrationDeadline: "2026-07-12", secondRegistrationFee: "80000",
};
const answers = {
  ...applicationDraft, name: "예시학생", gender: "여", part: "1", grade: "3", classNo: "11",
  studentPhone: "없음", guardianPhone: "01000000000", insurance: "no", consent: true,
};

function submit(payload: Record<string, unknown> = answers, origin = "https://app.example", target = formId, extra?: Record<string, unknown>) {
  return POST(new Request("https://app.example/api/retreat-applications", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ id, answers: payload, retreatId: "sample", formId: target, ...extra }),
  }));
}

describe("온라인 수련회 신청 접수", () => {
  beforeEach(() => {
    storage.clear();
    storage.set(formPath, form);
    authenticate.mockReset();
    vi.stubEnv("RETREAT_INSURANCE_ENABLED", undefined);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T09:00:00+09:00"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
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
      ...commonForm, paymentSchedule: "1월 30일까지",
    });
    expect((await submit()).status).toBe(201);
  });

  it("기존 1차·2차 등록기간이 적힌 신청서도 응답을 받는다", async () => {
    storage.set(formPath, { ...commonForm, firstRegistrationPeriod: "1월 10일", secondRegistrationPeriod: "1월 30일" });
    expect((await submit()).status).toBe(201);
  });

  it("새 등록 정보가 빠졌거나 유효하지 않으면 기존 안내가 남아 있어도 응답을 받지 않는다", async () => {
    storage.set(formPath, { ...form, secondRegistrationFee: "", paymentSchedule: "기존 안내" });
    expect((await submit()).status).toBe(403);
    storage.set(formPath, { ...form, firstRegistrationDeadline: "2026-02-30" });
    expect((await submit()).status).toBe(403);
    storage.set(formPath, { ...form, firstRegistrationFee: "-100" });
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

  it("승인된 신청서의 보험 동의와 암호문만 저장하고 제출 자료는 지정된 담당자에게만 준다", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const scope = { retreatId: "sample", formId, id };
    vi.stubEnv("RETREAT_INSURANCE_APPROVED_FORM", JSON.stringify({
      ...scope, exporterUid: "authorized-exporter", insurer: "가상 보험사", retainedUntil: "2026-08-01T00:00:00Z",
      spki: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    }));
    expect(insuranceSettings("sample", formId)).toBeNull();
    vi.stubEnv("RETREAT_INSURANCE_ENABLED", "true");
    const publicSettings = insuranceSettings("sample", formId)!.publicKey;
    expect(insuranceSettings("sample", otherFormId)).toBeNull();
    const example = "000000-0000000";
    const encrypted = await encryptInsuranceNumber(example, publicSettings, scope);
    const selected = { ...answers, insurance: "yes" };
    expect((await submit(selected)).status).toBe(400);
    expect((await submit(selected, undefined, undefined, { residentNumber: example, insurance: encrypted })).status).toBe(400);
    expect((await submit(selected, undefined, undefined, { insurance: { ...encrypted, consent: false } })).status).toBe(400);
    expect((await submit(answers, undefined, undefined, { insurance: encrypted })).status).toBe(400);
    expect(storage.has(responsePath)).toBe(false);

    expect((await submit(selected, undefined, undefined, { insurance: encrypted })).status).toBe(201);
    expect((await submit(selected, undefined, undefined, { insurance: encrypted })).status).toBe(200);
    const different = await encryptInsuranceNumber("000000-0000001", publicSettings, scope);
    expect((await submit(selected, undefined, undefined, { insurance: different })).status).toBe(409);
    expect(storage.get(responsePath)).toMatchObject({
      encryptedInsurance: { ...encrypted, consentedAt: Date.now() },
    });
    expect(JSON.stringify(storage.get(responsePath))).not.toContain(example);

    const makeExport = () => new Request("https://app.example/api/retreat-applications/insurance-export", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer synthetic-token" },
      body: JSON.stringify({ retreatId: "sample", formId }),
    });
    authenticate.mockResolvedValue({ uid: "other-admin", roles: { semester: "superAdmin", retreat: "superAdmin" } });
    expect((await exportInsurance(makeExport())).status).toBe(403);
    expect(storage.get(formPath)).not.toHaveProperty("insuranceExports");
    authenticate.mockResolvedValue({ uid: "authorized-exporter", roles: { semester: "none", retreat: "none" } });
    expect((await exportInsurance(makeExport())).status).toBe(403);
    authenticate.mockResolvedValue({ uid: "authorized-exporter", roles: { semester: "adminTeam", retreat: "adminTeam" } });
    const result = await exportInsurance(makeExport());
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(await result.json()).toEqual({ rows: [{ id, name: "예시학생", encrypted }] });
    expect(storage.get(formPath)).toMatchObject({
      insuranceExports: expect.objectContaining({ [Object.keys((storage.get(formPath) as { insuranceExports: object }).insuranceExports)[0]]: {
        actorUid: "authorized-exporter", requestedAt: Date.now(), count: 1,
      } }),
    });
    expect(JSON.stringify(storage.get(formPath))).not.toContain(example);
    const key = await readInsurancePrivateKey(privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    await expect(decryptInsuranceNumber(key, encrypted.ciphertext, scope)).resolves.toBe(example);
    await expect(decryptInsuranceNumber(key, encrypted.ciphertext, { ...scope, formId: otherFormId })).rejects.toThrow();

    vi.setSystemTime(new Date("2026-08-01T00:00:00Z"));
    expect((await exportInsurance(makeExport())).status).toBe(403);
    const expired = await exportPermission(new Request(`https://app.example/api/retreat-applications/insurance-export?retreatId=sample&formId=${formId}`));
    expect(await expired.json()).toEqual({ allowed: false });
  });
});
