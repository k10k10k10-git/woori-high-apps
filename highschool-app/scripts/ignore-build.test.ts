import { expect, it, vi } from "vitest";
import { shouldSkip } from "./ignore-build.mjs";

const answers = (spent: unknown, limit: unknown) => vi.fn(async (path: string) => path.includes("/spend")
  ? { data: { currentSpend: spent } }
  : { data: [{ scope: "project", amount: 0 }, { scope: "team", amount: limit }] });
const run = (options: object) => shouldSkip({ unchanged: false, token: "가짜", log: () => {}, ...options });

it("추가 사용액이 팀 한도에 닿으면 막고, 한도를 올리면 다시 빌드한다", async () => {
  expect(await run({ get: answers(0.99, 1) })).toBe(false);
  expect(await run({ get: answers(1, 1) })).toBe(true);
  expect(await run({ get: answers(1.5, 5) })).toBe(false);
});

it("바뀐 것이 없으면 조회하지 않고 건너뛴다", async () => {
  const get = answers(0, 1);
  expect(await run({ unchanged: true, get })).toBe(true);
  expect(get).not.toHaveBeenCalled();
});

it("열쇠가 없거나 조회가 실패하거나 응답이 이상하면 빌드하고, 열쇠를 기록에 남기지 않는다", async () => {
  const log = vi.fn();
  expect(await run({ token: undefined, get: answers(9, 1), log })).toBe(false);
  expect(await run({ token: "비밀열쇠", get: async () => { throw new Error("조회 실패 403"); }, log })).toBe(false);
  expect(await run({ get: answers(undefined, 1), log })).toBe(false);
  expect(log.mock.calls.flat().join()).not.toContain("비밀열쇠");
});
