import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("홈 화면 앱 설치 정보", () => {
  it("안드로이드 크롬의 설치 조건을 지킨다", () => {
    const value = manifest();
    // "browser"면 크롬이 "이 앱을 설치할 수 없습니다"로 막는다(2027-01-02 실사고).
    expect(value.display).toBe("standalone");
    expect(value.name).toBeTruthy();
    expect(value.start_url).toBe("/");
    const sizes = value.icons?.filter((icon) => icon.purpose !== "maskable").map((icon) => icon.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  });
});
