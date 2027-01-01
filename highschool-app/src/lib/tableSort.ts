// 표 제목 칸을 눌러 정렬할 때 쓰는 순수 함수.
export type SortDirection = "asc" | "desc";
export type TableSort<K extends string> = { key: K; direction: SortDirection } | null;
type SortValue = string | number | null | undefined;

const koCollator = new Intl.Collator("ko", { numeric: true, sensitivity: "base" });
const isEmpty = (value: SortValue) => value === null || value === undefined || value === "";

function compare(a: SortValue, b: SortValue): number {
  return typeof a === "number" && typeof b === "number" ? a - b : koCollator.compare(String(a), String(b));
}

/** 같은 칸을 다시 누르면 방향만 뒤집고, 다른 칸을 누르면 그 칸의 첫 방향으로 시작한다. */
export function nextSort<K extends string>(current: TableSort<K>, key: K, first: SortDirection = "asc"): TableSort<K> {
  if (current?.key !== key) return { key, direction: first };
  return { key, direction: current.direction === "asc" ? "desc" : "asc" };
}

/**
 * values 를 앞에서부터 차례로 견준다(예: 부서 → 학년 → 반). 값이 없는 줄은 방향과 관계없이 마지막이고,
 * 모두 같으면 받은 순서를 지킨다.
 */
export function sortRows<T>(rows: readonly T[], direction: SortDirection, values: (row: T) => SortValue[]): T[] {
  const sign = direction === "asc" ? 1 : -1;
  return rows.map(row => ({ row, values: values(row) })).sort((a, b) => {
    for (let index = 0; index < a.values.length; index += 1) {
      const left = a.values[index], right = b.values[index];
      if (isEmpty(left) || isEmpty(right)) {
        if (isEmpty(left) !== isEmpty(right)) return isEmpty(left) ? 1 : -1;
        continue;
      }
      const order = compare(left, right);
      if (order !== 0) return sign * order;
    }
    return 0;
  }).map(item => item.row);
}
