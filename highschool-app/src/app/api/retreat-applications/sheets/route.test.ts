import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { applicationDraft } from "@/features/retreatApplication/application";
import { formFields } from "@/features/retreatApplication/forms";

vi.mock("server-only", () => ({}));
const db = vi.hoisted(() => ({ shallow: vi.fn(), get: vi.fn(), transaction: vi.fn() }));
vi.mock("@/features/praise/server/supabaseAdmin", () => ({ getPraiseAdmin: () => ({ database: db }) }));

import { GET, POST } from "./route";

const token = "synthetic-token-for-retreat-sheet-sync";
const formId = "1da65b73-de74-470d-8122-be84e854ad6f";
const responseId = "348714d2-ebfb-454c-b641-5f80ffe68fde";
const endpoint = "https://app.example/api/retreat-applications/sheets";
const draft = Object.fromEntries(formFields.map(field => [field.key, `가상 ${field.label}`]));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RETREAT_SHEETS_SYNC_TOKEN", token);
});
afterEach(() => vi.unstubAllEnvs());

it("유효한 동기화 토큰 없이 비공개 자료를 읽지 않는다", async () => {
  expect((await GET(new Request(endpoint))).status).toBe(401);
  expect((await GET(new Request(endpoint, { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
  expect(db.shallow).not.toHaveBeenCalled();
});

it("각 신청서의 응답만 내보내고 계좌·원장 데이터는 내보내지 않는다", async () => {
  db.shallow.mockResolvedValue({ sample: true });
  db.get
    .mockResolvedValueOnce({ [formId]: draft })
    .mockResolvedValueOnce({ [responseId]: {
      ...applicationDraft, name: "예시학생", guardianPhone: "010-0000-0000", consent: true, submittedAt: 1798187119000,
    } });
  const response = await GET(new Request(endpoint, { headers: { authorization: `Bearer ${token}` } }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const body = await response.json();
  expect(body.forms).toEqual([{
    retreatId: "sample", formId, title: draft.title, sheetId: null,
    rows: [expect.arrayContaining(["348714D2", "예시학생", "010-0000-0000"])],
  }]);
  expect(JSON.stringify(body)).not.toContain("가상 입금 계좌");
  expect(db.get.mock.calls).toEqual([
    ["retreatsPrivate/sample/applicationForms"],
    [`retreatsPrivate/sample/applicationResponses/${formId}`],
  ]);
});

it("이미 있는 신청서에만 파일을 연결한다", async () => {
  db.transaction.mockImplementation(async (_path, update) => {
    const next = update({ ...draft, open: false });
    expect(update(null)).toBeUndefined();
    expect(next).toEqual({ ...draft, open: false, sheetId: "synthetic-file-id" });
    return { committed: true };
  });
  const response = await POST(new Request(endpoint, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ retreatId: "sample", formId, sheetId: "synthetic-file-id" }),
  }));
  expect(response.status).toBe(200);
  expect(db.transaction).toHaveBeenCalledWith(`retreatsPrivate/sample/applicationForms/${formId}`, expect.any(Function));
});
