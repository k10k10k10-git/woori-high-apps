/** 학기별 구독 묶음. 대상이 바뀌면 새 학기만 더하고 빠진 학기만 끊어, 이미 읽는 중인 학기를 다시 읽지 않는다. */
export function termSubscriptions(subscribe: (semesterId: string) => () => void) {
  const active = new Map<string, () => void>();
  const sync = (semesterIds: readonly string[]) => {
    for (const [id, stop] of active) if (!semesterIds.includes(id)) { active.delete(id); stop(); }
    for (const id of semesterIds) if (!active.has(id)) active.set(id, subscribe(id));
  };
  return { sync, stop: () => sync([]) };
}
