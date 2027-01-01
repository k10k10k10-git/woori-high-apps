import { expect, it } from "vitest";
import { nextSort, sortRows } from "./tableSort";

const rows = [
  { name: "나", bu: "2부", grade: 1, cls: 10 },
  { name: "가", bu: "1부", grade: 1, cls: 2 },
  { name: "다", bu: "", grade: 0, cls: 0 },
  { name: "라", bu: "1부", grade: 1, cls: 10 },
];
const names = (direction: "asc" | "desc") =>
  sortRows(rows, direction, row => [row.bu, row.grade || null, row.cls || null]).map(row => row.name).join("");

it("부서·학년·반을 차례로 견주고 반은 숫자 크기로 정렬한다", () => {
  expect(names("asc")).toBe("가라나다");
});
it("내림차순에서도 값이 없는 줄은 마지막이다", () => {
  expect(names("desc")).toBe("나라가다");
});
it("값이 같으면 받은 순서를 지키고 원본 배열은 바꾸지 않는다", () => {
  expect(sortRows(rows, "desc", () => ["같음"]).map(row => row.name).join("")).toBe("나가다라");
  expect(rows[0].name).toBe("나");
});
it("같은 칸은 방향을 뒤집고 다른 칸은 첫 방향으로 시작한다", () => {
  expect(nextSort(null, "name")).toEqual({ key: "name", direction: "asc" });
  expect(nextSort({ key: "name", direction: "asc" }, "name")).toEqual({ key: "name", direction: "desc" });
  expect(nextSort({ key: "name", direction: "desc" }, "time", "desc")).toEqual({ key: "time", direction: "desc" });
});
