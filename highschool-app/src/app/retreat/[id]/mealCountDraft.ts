// 식사 인원 탭의 입력 보호: 저장 전 입력과 뒤늦게 온 서버 값을 칸마다 합친다.
import type { MealAdjustment, MealCountData, MealPersonAssignment, MealRoleCounts, MealSlot } from "@/lib/types";

export interface MealDraft {
  base: MealRoleCounts;
  extraLabel: string;
  meals: MealSlot[];
  adjustments: MealAdjustment[];
  personAssignments: Record<string, MealPersonAssignment>;
}

export const EMPTY_COUNTS: MealRoleCounts = { staff: 0, teacher: 0, minister: 0, student: 0, extra: 0 };

export function toMealDraft(data: MealCountData | null): MealDraft {
  return {
    base: { ...EMPTY_COUNTS, ...data?.base },
    extraLabel: data?.extraLabel ?? "음향/조명",
    meals: data?.meals ?? [],
    adjustments: data?.adjustments ?? [],
    personAssignments: data?.personAssignments ?? {},
  };
}

type Dict = Record<string, unknown>;
const isDict = (value: unknown): value is Dict => typeof value === "object" && value !== null && !Array.isArray(value);
const isList = (value: unknown): value is Array<{ id: string }> => Array.isArray(value);
const byId = (list: Array<{ id: string }>): Dict => Object.fromEntries(list.map((item) => [item.id, item]));

/** undefined 인 칸은 없는 칸으로 본다(저장할 때 빠진다). 목록은 차례까지 견준다. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isList(a) && isList(b)) return a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
  if (!isDict(a) || !isDict(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => sameValue(a[key], b[key]));
}

/** saved(입력을 시작한 서버 값)와 견줘, 내가 고친 칸은 내 값을, 고치지 않은 칸은 서버의 새 값(theirs)을 쓴다. */
function merge(saved: unknown, mine: unknown, theirs: unknown): unknown {
  if (sameValue(saved, mine)) return theirs;
  if (isList(mine) && isList(theirs)) {
    const merged = merge(byId(isList(saved) ? saved : []), byId(mine), byId(theirs)) as Dict;
    const order = [...new Set([...theirs, ...mine].map((item) => item.id))];
    return order.filter((id) => merged[id] !== undefined).map((id) => merged[id]);
  }
  if (isDict(mine) && isDict(theirs)) {
    const before = isDict(saved) ? saved : {};
    const keys = [...new Set([...Object.keys(theirs), ...Object.keys(mine), ...Object.keys(before)])];
    return Object.fromEntries(keys.map((key) => [key, merge(before[key], mine[key], theirs[key])]).filter(([, value]) => value !== undefined));
  }
  return mine;
}

export function mergeMealDraft(saved: MealDraft, mine: MealDraft, theirs: MealDraft): MealDraft {
  return merge(saved, mine, theirs) as MealDraft;
}
