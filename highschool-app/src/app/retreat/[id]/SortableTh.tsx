import type { SortDirection, TableSort } from "@/lib/tableSort";

/** 누르면 정렬되는 표 제목 칸. 화살표는 `.table-header th[aria-sort]`가 그린다. */
export default function SortableTh<K extends string>({ label, sortKey, sort, onSort, first = "asc", className }: {
  label: string; sortKey: K; sort: TableSort<K>; onSort: (key: K, first: SortDirection) => void;
  first?: SortDirection; className?: string;
}) {
  const direction = sort?.key === sortKey ? sort.direction : undefined;
  // 누름은 칸 전체가 받는다. 키보드로 단추를 눌러도 click이 칸까지 올라온다.
  return <th scope="col" className={className} onClick={() => onSort(sortKey, first)}
    aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none"}>
    <button type="button" className="rounded select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">{label}</button>
  </th>;
}
