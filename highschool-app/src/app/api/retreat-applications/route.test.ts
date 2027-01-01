import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applicationDraft } from "@/features/retreatApplication/application";
import { eventFields, paymentAccountField, teacherAttendanceResponsesPath } from "@/features/retreatApplication/forms";
import { encryptInsuranceNumber } from "@/features/retreatApplication/insuranceCrypto";
import { insuranceSettings } from "@/features/retreatApplication/insuranceSettings";
import { readTeacherAttendanceResponses } from "@/features/retreatApplication/teacherAttendance";

vi.mock("server-only", () => ({}));
const storage = vi.hoisted(() => new Map<string, unknown>());
const authenticate = vi.hoisted(() => vi.fn());
const readRetreatHomeroomNames = vi.hoisted(() => vi.fn<(year: number) => Promise<unknown>>());
vi.mock("@/features/praise/server/httpAuth", () => ({ authenticatePraiseRequest: authenticate }));
vi.mock("@/features/praise/server/supabaseAdmin", () => ({
  PraiseRequestError: class extends Error {},
  getPraiseAdmin: () => ({
    readRetreatHomeroomNames,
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
import { POST as submitTeacherAttendance } from "./teacher-attendance/route";
import { GET as exportPermission, POST as exportInsurance } from "./insurance-export/route";
import { getApplicationClassChoices, getPublishedForm } from "@/features/retreatApplication/settings";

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

describe("교사 참석확인 응답", () => {
  const teacherPath = `${teacherAttendanceResponsesPath("sample", formId)}/${id}`;
  const teacherAnswers = {
    name: " 예시교사 ", status: "부분참", partialDate: "2027-01-30", departureTime: " 토요일 오전 ",
    travel: "자차 이용", departurePlace: "예시역", childrenCount: "02명", insuranceConsent: false, carpoolAvailable: false,
  };
  const teacherForm = { ...commonForm, dates: "2027-01-29~2027-01-31", paymentSchedule: "이전 입금 안내" };

  function submitTeacher(draft: Record<string, unknown> = teacherAnswers, origin = "https://app.example", extra?: Record<string, unknown>) {
    return submitTeacherAttendance(new Request("https://app.example/api/retreat-applications/teacher-attendance", {
      method: "POST", headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ id, formId, retreatId: "sample", answers: draft, ...extra }),
    }));
  }

  beforeEach(() => {
    storage.clear();
    storage.set(formPath, teacherForm);
    authenticate.mockReset();
    vi.stubEnv("RETREAT_INSURANCE_ENABLED", undefined);
    vi.stubEnv("RETREAT_INSURANCE_APPROVED_FORM", undefined);
    vi.stubEnv("RETREAT_INSURANCE_PRIVATE_KEY", undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each(["자차 이용", "카풀 필요"])("%s 출발지를 저장하고 동일한 제출의 재시도는 성공한다", async travel => {
    const { carpoolAvailable, ...details } = teacherAnswers;
    const answers = { ...details, travel, ...(travel === "자차 이용" ? { carpoolAvailable } : {}) };
    expect((await submitTeacher(answers)).status).toBe(201);
    const saved = storage.get(teacherPath);
    expect(saved).toEqual({
      ...answers, name: "예시교사", departureTime: "토요일 오전", childrenCount: "2", submittedAt: expect.any(Number),
    });
    expect((await submitTeacher(answers)).status).toBe(200);
    expect((await submitTeacher({ ...answers, name: "다른교사" })).status).toBe(409);
    expect(storage.get(teacherPath)).toBe(saved);
    expect(storage.has(responsePath)).toBe(false);
  });

  it("필수 항목이 생기기 전에 저장된 응답의 재시도를 지원한다", async () => {
    const previous = { name: "예전교사", bu: "1부", status: "부분참", partialSchedule: "토요일 오전" };
    expect((await submitTeacher(previous)).status).toBe(400);
    storage.set(teacherPath, { ...previous, submittedAt: Date.now() });
    expect((await submitTeacher(previous)).status).toBe(200);
    expect(storage.get(teacherPath)).toMatchObject(previous);
    const oldConsent = { ...teacherAnswers, insuranceConsent: true };
    const oldResponse = { ...oldConsent, submittedAt: Date.now() };
    storage.set(teacherPath, oldResponse);
    expect((await submitTeacher(oldConsent)).status).toBe(200);
    expect(storage.get(teacherPath)).toEqual(oldResponse);
  });

  it.each(["partialDate", "departureTime", "travel", "departurePlace"])("부분 참석 응답에서 %s가 비면 저장하지 않는다", async field => {
    const draft = { ...teacherAnswers, ...(field === "travel" ? { departurePlace: "" } : {}), [field]: "" };
    expect((await submitTeacher(draft)).status).toBe(400);
    expect(storage.has(teacherPath)).toBe(false);
  });

  it("자차 응답은 카풀 운영 여부와 가능 인원을 검증하고 이전 응답의 재시도는 받는다", async () => {
    const old = { ...teacherAnswers, carpoolAvailable: undefined };
    const withoutChoice = await submitTeacher(old);
    expect(withoutChoice.status).toBe(400);
    expect(await withoutChoice.json()).toMatchObject({ error: "카풀 운영 가능 여부를 선택해 주세요." });
    const withoutSeats = await submitTeacher({ ...teacherAnswers, carpoolAvailable: true });
    expect(withoutSeats.status).toBe(400);
    expect(await withoutSeats.json()).toMatchObject({ error: "탑승 가능 인원을 1명 이상 입력해 주세요." });
    for (const carpoolSeats of [0, -1, 1.5, 100, "3"]) {
      expect((await submitTeacher({ ...teacherAnswers, carpoolAvailable: true, carpoolSeats })).status).toBe(400);
    }
    expect((await submitTeacher({ ...teacherAnswers, travel: "카풀 필요", carpoolAvailable: true, carpoolSeats: 3 })).status).toBe(400);
    expect((await submitTeacher({ ...teacherAnswers, carpoolSeats: 3 })).status).toBe(400);
    expect(storage.has(teacherPath)).toBe(false);

    storage.set(teacherPath, { ...old, submittedAt: Date.now() });
    expect((await submitTeacher(old)).status).toBe(200);
    expect(readTeacherAttendanceResponses({ [id]: storage.get(teacherPath) })).toHaveLength(1);
    storage.delete(teacherPath);

    const offered = { ...teacherAnswers, carpoolAvailable: true, carpoolSeats: 3 };
    expect((await submitTeacher(offered)).status).toBe(201);
    expect((await submitTeacher(offered)).status).toBe(200);
    expect(readTeacherAttendanceResponses({ [id]: storage.get(teacherPath) })[0])
      .toMatchObject({ carpoolAvailable: true, carpoolSeats: 3 });
  });

  it("신청서가 없거나 마감·삭제되면 접수를 막고 기존 교사 응답은 보존한다", async () => {
    expect((await submitTeacher()).status).toBe(201);
    const saved = storage.get(teacherPath);
    for (const stored of [{ ...teacherForm, open: false }, { ...teacherForm, deleted: true }]) {
      storage.set(formPath, stored);
      expect((await submitTeacher()).status).toBe(403);
      expect(storage.get(teacherPath)).toBe(saved);
    }
    storage.delete(formPath);
    expect((await submitTeacher()).status).toBe(403);
    expect(storage.get(teacherPath)).toBe(saved);
  });

  it("신청서에 없는 날짜, 번호 필드와 외부 출처를 거절한다", async () => {
    expect((await submitTeacher({ ...teacherAnswers, partialDate: "2027-01-31" })).status).toBe(400);
    expect((await submitTeacher({ ...teacherAnswers, insuranceNumber: "000000-0000000" })).status).toBe(400);
    expect((await submitTeacher({ ...teacherAnswers, travel: "" })).status).toBe(400);
    expect((await submitTeacher(teacherAnswers, "https://other.example")).status).toBe(403);
    expect([...storage.keys()]).toEqual([formPath]);
  });

  it("동의한 교사 번호만 저장하고 수련회 행정팀에 단건으로 공개한다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-28T09:00:00+09:00"));
    const consented = { ...teacherAnswers, insuranceConsent: true };
    expect((await submitTeacher(consented)).status).toBe(403);
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    vi.stubEnv("RETREAT_INSURANCE_ENABLED", "true");
    vi.stubEnv("RETREAT_INSURANCE_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    const published = await getPublishedForm("sample", formId);
    const settings = insuranceSettings("sample", formId, published?.insuranceRetainedUntil)!;
    const scope = { retreatId: "sample", formId, id, kind: "teacher" } as const;
    const number = "000000-0000001";
    const insurance = await encryptInsuranceNumber(number, settings.publicKey, scope);
    expect((await submitTeacher(consented)).status).toBe(400);
    expect((await submitTeacher(consented, undefined, { insurance: number })).status).toBe(400);
    expect((await submitTeacher(consented, undefined, { insurance: { ...insurance, consent: false } })).status).toBe(400);
    expect((await submitTeacher(teacherAnswers, undefined, { insurance })).status).toBe(400);
    expect(storage.has(teacherPath)).toBe(false);
    expect((await submitTeacher(consented, undefined, { insurance })).status).toBe(201);
    expect((await submitTeacher(consented, undefined, { insurance })).status).toBe(200);
    const saved = storage.get(teacherPath) as Record<string, unknown>;
    expect(saved).toMatchObject({ encryptedInsurance: { ...insurance, consentedAt: Date.now() } });
    expect(JSON.stringify(saved)).not.toContain(number);
    const [response] = readTeacherAttendanceResponses({ [id]: saved });
    expect(response).toMatchObject({ insuranceSealed: true, insuranceConsent: true });
    expect(response).not.toHaveProperty("encryptedInsurance");

    const reveal = (overrides: Record<string, unknown> = {}) => exportInsurance(new Request("https://app.example/api/retreat-applications/insurance-export", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer synthetic-token" },
      body: JSON.stringify({ ...scope, ...overrides }),
    }));
    for (const retreat of ["superAdmin", "pastor", "leader", "none"]) {
      authenticate.mockResolvedValue({ uid: "other-admin", roles: { semester: "adminTeam", retreat } });
      expect((await reveal()).status).toBe(403);
    }
    expect(storage.get(formPath)).not.toHaveProperty("insuranceViews");
    authenticate.mockResolvedValue({ uid: "retreat-admin", roles: { semester: "none", retreat: "adminTeam" } });
    expect((await reveal({ id: undefined })).status).toBe(400);
    storage.set(teacherPath, { ...saved, insuranceConsent: false });
    expect((await reveal()).status).toBe(404);
    storage.set(teacherPath, saved);
    storage.set(responsePath, { ...answers, insurance: "yes", encryptedInsurance: saved.encryptedInsurance });
    expect((await reveal({ kind: undefined })).status).toBe(409);
    const revealed = await reveal();
    expect(revealed.status).toBe(200);
    expect(revealed.headers.get("cache-control")).toContain("no-store");
    expect(await revealed.json()).toEqual({ number });
    const views = (storage.get(formPath) as { insuranceViews: object }).insuranceViews;
    expect(Object.values(views)).toEqual([{ actorUid: "retreat-admin", requestedAt: Date.now(), responseId: id, kind: "teacher" }]);
    vi.setSystemTime(new Date("2027-02-01T00:00:00+09:00"));
    expect((await reveal()).status).toBe(403);
  });
});

describe("온라인 수련회 신청 접수", () => {
  beforeEach(() => {
    storage.clear();
    storage.set(formPath, form);
    authenticate.mockReset();
    readRetreatHomeroomNames.mockReset().mockResolvedValue(null);
    vi.stubEnv("RETREAT_INSURANCE_ENABLED", undefined);
    vi.stubEnv("RETREAT_INSURANCE_APPROVED_FORM", undefined);
    vi.stubEnv("RETREAT_INSURANCE_PRIVATE_KEY", undefined);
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

  it("보험 미신청은 비공개 응답 한 건만 저장하고 재시도를 기존 접수로 반환한다", async () => {
    const first = await submit();
    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({ receipt: "348714D2" });
    expect(first.headers.get("cache-control")).toContain("no-store");
    expect((await submit({ ...answers, guardianPhone: "010-0000-0000" })).status).toBe(200);
    expect((await submit({ ...answers, name: "다른학생" })).status).toBe(409);
    expect([...storage.keys()]).toEqual([formPath, responsePath]);
    expect(storage.get(responsePath)).toMatchObject({ name: "예시학생", guardianPhone: "010-0000-0000", insurance: "no" });
  });

  it("같은 접수 ID를 다른 신청서에 사용해도 응답을 서로 섞지 않는다", async () => {
    storage.set(`retreatsPrivate/sample/applicationForms/${otherFormId}`, form);
    expect((await submit()).status).toBe(201);
    expect((await submit({ ...answers, name: "다른학생" }, "https://app.example", otherFormId)).status).toBe(201);
    expect(storage.get(responsePath)).toMatchObject({ name: "예시학생" });
    expect(storage.get(`retreatsPrivate/sample/applicationResponses/${otherFormId}/${id}`)).toMatchObject({ name: "다른학생" });
  });

  it("반 편성, 보험 선택, 개인정보 입력 제한을 서버에서도 검사한다", async () => {
    storage.set(formPath, { ...form, dates: "2026-12-30~2027-01-02" });
    storage.set("classes/2026", { "1-3-11": { teacher: "예시교사" }, "2-3-3": { teacher: "다른교사" } });
    storage.set("classes/2027", { "2-3-11": { teacher: "다음해교사" } });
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
    expect(storage.size).toBe(3);
  });

  it("시작일 연도의 반 번호와 담당 선생님 이름만 신청서에 전달한다", async () => {
    storage.set("retreats/sample/year", 2027);
    storage.set("classes/2026", {
      "1-3-11": { teacher: "예시교사 선생님", students: { s1: { name: "비공개 예시 학생", phone: "010-0000-0000" } } },
      "1-3-4": { teacher: "" },
      "1-3-6": { teacher: "예시교사 010-0000-0000" },
      "1-3-8": { teacher: "예시담임 선생님/공동담임선생님" },
      "1-3-04": { teacher: "잘못된 반" },
    });
    storage.set("classes/2027", { "2-1-7": { teacher: "다음해교사" } });

    expect(await getApplicationClassChoices("sample", "2026-12-30~2027-01-02")).toEqual({
      "1-3": { "4": "4반", "6": "6반", "8": "8반-예시담임, 공동담임선생님", "11": "11반-예시교사선생님" },
    });
    expect(await getApplicationClassChoices("sample", "기존 일정 안내")).toEqual({
      "2-1": { "7": "7반-다음해교사선생님" },
    });
  });

  it("우리틴즈 공동 담임은 출석부에 등록된 반에만 표시하고 조회 오류에는 기존 이름을 쓴다", async () => {
    storage.set("classes/2027", {
      "1-1-3": { teacher: "예시담임" },
      "1-1-4": { teacher: "다른교사" },
    });
    readRetreatHomeroomNames.mockResolvedValueOnce({
      "1-1-3": ["예시담임 선생님", "공동담임선생님"],
      "1-1-4": ["다른교사", "공개 금지 010-0000-0000"],
      "1-1-5": ["미등록교사", "미등록공동담임"],
    });
    expect(await getApplicationClassChoices("sample", "2027-01-29~2027-01-31")).toEqual({
      "1-1": { "3": "3반-예시담임, 공동담임선생님", "4": "4반-다른교사선생님" },
    });
    expect(readRetreatHomeroomNames).toHaveBeenCalledExactlyOnceWith(2027);

    readRetreatHomeroomNames.mockRejectedValueOnce(new Error("조회 실패"));
    expect(await getApplicationClassChoices("sample", "2027-01-29")).toEqual({
      "1-1": { "3": "3반-예시담임선생님", "4": "4반-다른교사선생님" },
    });
  });

  it("반 편성이 바뀌어도 같은 응답의 재시도는 기존 접수로 반환한다", async () => {
    storage.set(formPath, { ...form, dates: "2026-07-24" });
    storage.set("classes/2026", { "1-3-11": { teacher: "예시교사" } });
    expect((await submit()).status).toBe(201);
    const submitted = storage.get(responsePath);

    storage.set("classes/2026", { "1-3-4": { teacher: "새교사" } });
    expect((await submit()).status).toBe(200);
    expect((await submit(answers, undefined, formId, { id: otherFormId })).status).toBe(400);
    expect(storage.get(responsePath)).toBe(submitted);
    expect(storage.has(`retreatsPrivate/sample/applicationResponses/${formId}/${otherFormId}`)).toBe(false);
  });

  it("다른 출처와 과도하게 큰 요청을 거부한다", async () => {
    expect((await submit(answers, "https://other.example")).status).toBe(403);
    expect((await submit({ ...answers, notes: "가".repeat(4000) })).status).toBe(413);
    expect(storage.size).toBe(1);
  });

  it("기존 및 신규 신청서에서 별도 표시 없이 일정 종료일까지 보험 번호를 접수한다", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    vi.stubEnv("RETREAT_INSURANCE_ENABLED", "true");
    vi.stubEnv("RETREAT_INSURANCE_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    expect(insuranceSettings("sample", formId)).toBeNull();

    storage.set("retreats/sample/periods", { summer: { startDate: "2026-07-24", endDate: "2026-07-26" } });
    const existingForm = { ...commonForm, dates: "7월 24일부터 26일까지", paymentSchedule: "등록비 안내" };
    const newForm = { ...form, dates: "2026-07-24~2026-07-26" };
    const selected = { ...answers, insurance: "yes" };
    const example = "000000-0000000";
    for (const [target, savedForm] of [[formId, existingForm], [otherFormId, newForm]] as const) {
      storage.set(`retreatsPrivate/sample/applicationForms/${target}`, savedForm);
      const published = await getPublishedForm("sample", target);
      expect(published?.insuranceRetainedUntil).toBe("2026-07-26T14:59:59.999Z");
      const settings = insuranceSettings("sample", target, published?.insuranceRetainedUntil);
      expect(settings?.publicKey.retainedUntil).toBe(published?.insuranceRetainedUntil);
      const insurance = await encryptInsuranceNumber(example, settings!.publicKey, { retreatId: "sample", formId: target, id });
      expect((await submit(selected, undefined, target)).status).toBe(400);
      expect((await submit(selected, undefined, target, { insurance })).status).toBe(201);
      const saved = storage.get(`retreatsPrivate/sample/applicationResponses/${target}/${id}`);
      expect(saved).toMatchObject({ encryptedInsurance: { ...insurance, consentedAt: Date.now() } });
      expect(JSON.stringify(saved)).not.toContain(example);
    }

    const previousId = "40aa33c7-bfaa-4a25-9fd3-647517b18cb4";
    const previousPath = `retreatsPrivate/sample/applicationResponses/${formId}/${previousId}`;
    const previous = { ...selected, guardianPhone: "010-0000-0000", submittedAt: Date.now() };
    storage.set(previousPath, previous);
    expect((await submit(selected, undefined, formId, { id: previousId })).status).toBe(200);
    expect((await submit({ ...selected, name: "다른학생" }, undefined, formId, { id: previousId })).status).toBe(400);
    expect(storage.get(previousPath)).toBe(previous);

    const reveal = () => exportInsurance(new Request("https://app.example/api/retreat-applications/insurance-export", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer synthetic-token" },
      body: JSON.stringify({ retreatId: "sample", formId: otherFormId, id }),
    }));
    authenticate.mockResolvedValue({ uid: "pastor", roles: { semester: "none", retreat: "pastor" } });
    expect((await reveal()).status).toBe(403);
    authenticate.mockResolvedValue({ uid: "retreat-admin", roles: { semester: "none", retreat: "adminTeam" } });
    vi.setSystemTime(new Date("2026-07-26T23:59:58+09:00"));
    expect(await (await reveal()).json()).toEqual({ number: example });
    vi.setSystemTime(new Date("2026-07-27T00:00:00+09:00"));
    expect((await reveal()).status).toBe(403);
    expect((await submit(selected, undefined, otherFormId)).status).toBe(403);
  });

  it("암호화 설정이나 종료일을 확인할 수 없으면 보험 미신청 응답만 받는다", async () => {
    const selected = { ...answers, insurance: "yes" };
    storage.set(formPath, { ...form, dates: "2026-07-24~2026-07-26" });
    expect((await submit(selected)).status).toBe(403);
    storage.set(formPath, { ...form, dates: "일정 미정" });
    expect((await getPublishedForm("sample", formId))?.insuranceRetainedUntil).toBeNull();
    expect((await submit(selected)).status).toBe(403);
    expect((await submit()).status).toBe(201);
    expect(storage.get(responsePath)).not.toHaveProperty("encryptedInsurance");
  });

  it("옛 신청서 일정이 텍스트이면 연결된 수련회의 종료일을 사용한다", async () => {
    storage.set(formPath, { ...commonForm, dates: "기존 일정 안내", paymentSchedule: "등록비 안내" });
    storage.set("retreats/sample/endDate", "2026-07-26");
    expect((await getPublishedForm("sample", formId))?.insuranceRetainedUntil).toBe("2026-07-26T14:59:59.999Z");
  });

  it("승인된 신청서에서 동의한 암호문만 저장하고 수련회 행정팀에만 복호화한 번호를 준다", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const scope = { retreatId: "sample", formId, id };
    const approvedForm = { retreatId: "sample", formId, retainedUntil: "2026-08-01T00:00:00Z" };
    vi.stubEnv("RETREAT_INSURANCE_APPROVED_FORM", JSON.stringify(approvedForm));
    expect(insuranceSettings("sample", formId)).toBeNull();
    vi.stubEnv("RETREAT_INSURANCE_ENABLED", "true");
    expect(insuranceSettings("sample", formId)).toBeNull();
    vi.stubEnv("RETREAT_INSURANCE_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    vi.stubEnv("RETREAT_INSURANCE_APPROVED_FORM", JSON.stringify({ ...approvedForm, spki: "other-key" }));
    expect(insuranceSettings("sample", formId)).toBeNull();
    vi.stubEnv("RETREAT_INSURANCE_APPROVED_FORM", JSON.stringify({ ...approvedForm, insurer: " " }));
    expect(insuranceSettings("sample", formId)).toBeNull();
    vi.stubEnv("RETREAT_INSURANCE_APPROVED_FORM", JSON.stringify({ ...approvedForm, insurer: " 가상 보험사 " }));
    expect(insuranceSettings("sample", formId)?.publicKey.insurer).toBe("가상 보험사");
    vi.stubEnv("RETREAT_INSURANCE_APPROVED_FORM", JSON.stringify(approvedForm));
    const publicSettings = insuranceSettings("sample", formId)!.publicKey;
    expect(publicSettings).not.toHaveProperty("insurer");
    expect(publicSettings.spki).toBe(publicKey.export({ type: "spki", format: "der" }).toString("base64"));
    expect(await getPublishedForm("sample", formId)).not.toHaveProperty("privateKey");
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

    const makeExport = (payload: Record<string, unknown> = {}) => new Request("https://app.example/api/retreat-applications/insurance-export", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer synthetic-token" },
      body: JSON.stringify({ retreatId: "sample", formId, ...payload }),
    });
    const makePermission = () => new Request(`https://app.example/api/retreat-applications/insurance-export?retreatId=sample&formId=${formId}`, {
      headers: { authorization: "Bearer synthetic-token" },
    });
    for (const retreat of ["superAdmin", "pastor", "leader", "none"]) {
      authenticate.mockResolvedValue({ uid: "other-admin", roles: { semester: "adminTeam", retreat } });
      expect(await (await exportPermission(makePermission())).json()).toEqual({ allowed: false });
      expect((await exportInsurance(makeExport({ id }))).status).toBe(403);
      expect((await exportInsurance(makeExport())).status).toBe(403);
    }
    expect(storage.get(formPath)).not.toHaveProperty("insuranceExports");
    expect(storage.get(formPath)).not.toHaveProperty("insuranceViews");

    authenticate.mockResolvedValue({ uid: "retreat-admin", roles: { semester: "none", retreat: "adminTeam" } });
    expect(await (await exportPermission(makePermission())).json()).toEqual({ allowed: true });
    expect((await exportInsurance(makeExport({ id, formId: otherFormId }))).status).toBe(403);
    expect((await exportInsurance(makeExport({ id: null }))).status).toBe(400);
    expect((await exportInsurance(makeExport({ id: otherFormId }))).status).toBe(404);
    const savedResponse = storage.get(responsePath) as Record<string, unknown>;
    storage.set(responsePath, { ...savedResponse, consent: false });
    expect((await exportInsurance(makeExport({ id }))).status).toBe(404);
    storage.set(responsePath, savedResponse);
    storage.set(`retreatsPrivate/sample/applicationResponses/${formId}/${otherFormId}`, savedResponse);
    expect((await exportInsurance(makeExport({ id: otherFormId }))).status).toBe(409);
    storage.delete(`retreatsPrivate/sample/applicationResponses/${formId}/${otherFormId}`);
    expect(storage.get(formPath)).not.toHaveProperty("insuranceViews");

    storage.set(formPath, { ...form, open: false });
    const revealed = await exportInsurance(makeExport({ id }));
    expect(revealed.status).toBe(200);
    expect(revealed.headers.get("cache-control")).toContain("no-store");
    expect(await revealed.json()).toEqual({ number: example });
    expect(storage.get(formPath)).toMatchObject({
      insuranceViews: expect.objectContaining({ [Object.keys((storage.get(formPath) as { insuranceViews: object }).insuranceViews)[0]]: {
        actorUid: "retreat-admin", requestedAt: Date.now(), responseId: id,
      } }),
    });

    const result = await exportInsurance(makeExport());
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(await result.json()).toEqual({ rows: [{ id, name: "예시학생", number: example }] });
    expect(storage.get(formPath)).toMatchObject({
      insuranceExports: expect.objectContaining({ [Object.keys((storage.get(formPath) as { insuranceExports: object }).insuranceExports)[0]]: {
        actorUid: "retreat-admin", requestedAt: Date.now(), count: 1,
      } }),
    });
    expect(JSON.stringify(storage.get(formPath))).not.toContain(example);
    expect(storage.get(responsePath)).toEqual(savedResponse);

    const savedForm = storage.get(formPath) as Record<string, unknown>;
    storage.set(formPath, { ...savedForm, deleted: true });
    expect((await exportInsurance(makeExport({ id }))).status).toBe(403);
    storage.set(formPath, savedForm);
    vi.setSystemTime(new Date("2026-08-01T00:00:00Z"));
    expect((await exportInsurance(makeExport())).status).toBe(403);
    const expired = await exportPermission(makePermission());
    expect(await expired.json()).toEqual({ allowed: false });
  });
});
