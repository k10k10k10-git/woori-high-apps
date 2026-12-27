import { expect, it } from "vitest";
import { formatApplicationDates, readApplicationDateRange, readApplicationDates, readApplicationEndDate } from "./dates";

it("선택 날짜를 정렬해 표시하고 기존 일정 문자열을 유지한다", () => {
  const dates = "2028-03-01, 2028-02-29,2028-02-29";
  expect(readApplicationDates(dates)).toEqual(["2028-02-29", "2028-03-01"]);
  expect(readApplicationEndDate(dates)).toBe("2028-03-01");
  expect(formatApplicationDates(dates)).toBe("2028. 2. 29. · 2028. 3. 1.");
  expect(readApplicationDates("2027-02-29")).toBeNull();
  expect(formatApplicationDates("7. 24. (금) – 7. 26. (일)")).toBe("7. 24. (금) – 7. 26. (일)");
});

it("시작일과 종료일 사이에 물결표를 표시하고 날짜 범위를 검증한다", () => {
  expect(readApplicationDateRange("2027-01-30~2027-02-02")).toEqual(["2027-01-30", "2027-02-02"]);
  expect(readApplicationEndDate("2027-01-30~2027-02-02")).toBe("2027-02-02");
  expect(readApplicationEndDate("일정 미정")).toBeNull();
  expect(formatApplicationDates("2027-01-30~2027-02-02")).toBe("2027. 1. 30. ~ 2027. 2. 2.");
  expect(formatApplicationDates("2027-02-02~2027-02-02")).toBe("2027. 2. 2. ~ 2027. 2. 2.");
  expect(readApplicationDateRange("2027-02-02~2027-01-30")).toBeNull();
  expect(readApplicationDateRange("2027-02-29~2027-03-01")).toBeNull();
});
