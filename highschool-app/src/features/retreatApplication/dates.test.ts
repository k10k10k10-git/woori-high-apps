import { expect, it } from "vitest";
import { formatApplicationDates, readApplicationDates } from "./dates";

it("선택 날짜를 정렬해 표시하고 기존 일정 문자열을 유지한다", () => {
  const dates = "2028-03-01, 2028-02-29,2028-02-29";
  expect(readApplicationDates(dates)).toEqual(["2028-02-29", "2028-03-01"]);
  expect(formatApplicationDates(dates)).toBe("2028. 2. 29. · 2028. 3. 1.");
  expect(readApplicationDates("2027-02-29")).toBeNull();
  expect(formatApplicationDates("7. 24. (금) – 7. 26. (일)")).toBe("7. 24. (금) – 7. 26. (일)");
});
