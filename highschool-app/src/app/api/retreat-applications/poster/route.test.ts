import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";
import { retreatPosterUrl } from "@/features/retreatApplication/poster";

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), get: vi.fn(), upload: vi.fn(), download: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/praise/server/httpAuth", () => ({ authenticatePraiseRequest: mocks.authenticate }));
vi.mock("@/features/praise/server/supabaseAdmin", () => ({
  PraiseRequestError: class extends Error {},
  getPraiseAdmin: () => ({
    database: { get: mocks.get },
    storage: { from: () => ({ upload: mocks.upload, download: mocks.download }) },
  }),
}));

const formId = "1da65b73-de74-470d-8122-be84e854ad6f";
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XutUAAAAASUVORK5CYII=", "base64");
const form = {
  title: "예시 신청서", scripture: "예시 말씀", dates: "1월 1일", venue: "예시 장소", address: "예시 주소",
  paymentSchedule: "예시 입금 일정", paymentAccount: "예시 계좌", open: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authenticate.mockResolvedValue({ roles: { semester: "none", retreat: "adminTeam" } });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.download.mockResolvedValue({ data: new Blob([image], { type: "image/png" }) });
});

function uploadRequest(body: BodyInit = image) {
  return new Request("https://example.test" + retreatPosterUrl("retreat", formId), {
    method: "POST", headers: { "content-type": "image/png" }, body,
  });
}

it("행정 권한으로 올린 이미지 중 공유 신청서에 연결된 포스터만 반환한다", async () => {
  const response = await POST(uploadRequest());
  expect(response.status).toBe(201);
  const { posterId } = await response.json();
  const path = `retreat-application-posters/retreat/${formId}/${posterId}`;
  expect(mocks.upload).toHaveBeenCalledWith(path, image, { upsert: true, contentType: "image/png" });
  expect((await POST(uploadRequest())).status).toBe(201);
  expect(mocks.upload.mock.calls[1][0]).toBe(path);

  const request = new Request("https://example.test" + retreatPosterUrl("retreat", formId, posterId));
  mocks.get.mockResolvedValue(form);
  expect((await GET(request)).status).toBe(404);
  mocks.get.mockResolvedValue({ ...form, deleted: true, posterId });
  expect((await GET(request)).status).toBe(404);
  expect(mocks.download).not.toHaveBeenCalled();
  mocks.get.mockResolvedValue({ ...form, posterId });
  const poster = await GET(request);
  expect(poster.status).toBe(200);
  expect(poster.headers.get("Content-Type")).toBe("image/png");
  expect(Buffer.from(await poster.arrayBuffer())).toEqual(image);
  expect(mocks.download).toHaveBeenCalledWith(path);
});

it("행정 권한이 없거나 파일이 이미지가 아니면 저장하지 않는다", async () => {
  mocks.authenticate.mockResolvedValueOnce({ roles: { semester: "none", retreat: "none" } });
  expect((await POST(uploadRequest())).status).toBe(403);
  expect((await POST(uploadRequest("<svg></svg>"))).status).toBe(415);
  expect(mocks.upload).not.toHaveBeenCalled();
});
