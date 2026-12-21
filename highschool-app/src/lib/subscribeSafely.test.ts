import { expect, it, vi } from "vitest";
import { subscribeSafely } from "./subscribeSafely";

it("정상 구독의 해제 함수를 그대로 돌려준다", () => {
  const unsubscribe = vi.fn();
  const onError = vi.fn();
  expect(subscribeSafely(() => unsubscribe, onError)).toBe(unsubscribe);
  expect(onError).not.toHaveBeenCalled();
});

it("등록 오류는 비동기로 전달하고 그 전에 해제하면 버린다", async () => {
  const fail = () => { throw new Error("잘못된 구독 경로"); };
  const onError = vi.fn();
  subscribeSafely(fail, onError);
  expect(onError).not.toHaveBeenCalled();

  const cancelled = vi.fn();
  subscribeSafely(fail, cancelled)();
  await Promise.resolve();

  expect(onError).toHaveBeenCalledWith(new Error("잘못된 구독 경로"));
  expect(cancelled).not.toHaveBeenCalled();
});
