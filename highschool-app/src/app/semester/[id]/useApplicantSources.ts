"use client";

import { useCallback, useEffect, useState } from "react";
import { subscribeApplicationsPrivate, subscribeClassesByYear, subscribeStaffByYear } from "@/features/semester/db";
import type { ApplicationPrivate, ClassInfo, StaffPerson } from "@/features/semester/types";
import { useLoadErrors } from "@/lib/useLoadErrors";

export interface ApplicantSources {
  classes: ClassInfo[];
  staff: StaffPerson[];
  /** 🔒 신청 상세(연락처·지원 동기). 읽을 권한이 없으면 언제나 비어 있다. */
  privateMap: Record<string, ApplicationPrivate>;
  /** 신청 상세가 도착했는가. 도착 전에 접수 창을 열면 빈 값이 기존 연락처를 덮어쓴다. */
  privateReady: boolean;
  /** 학생·스탭 명단의 첫 응답을 기다리는 중 */
  loading: boolean;
  errors: { classes?: string; staff?: string; private?: string };
  retry: () => void;
}

interface Params {
  /** 학기·계정이 담긴 읽기 범위. 권한을 확인하지 못했으면 null */
  scope: string | null;
  sid: string;
  tab: string;
  /** 탭이 실제로 그려졌는가(기본 자료 도착) */
  shown: boolean;
  canEdit: boolean;
}

type Values = {
  key: string | null;
  classes?: ClassInfo[];
  staff?: StaffPerson[];
  privateMap?: Record<string, ApplicationPrivate>;
};

const NO_VALUES: Values = { key: null };
const NO_CLASSES: ClassInfo[] = [];
const NO_STAFF: StaffPerson[] = [];
const NO_PRIVATE: Record<string, ApplicationPrivate> = {};

/**
 * 신청·배치가 함께 쓰는 학생·스탭 명단과 신청 상세.
 * 두 탭 중 하나를 처음 열 때 읽기 시작해 학기 화면을 떠날 때까지 구독을 유지한다 —
 * 읽기 엔진은 마지막 구독이 끝나면 값을 버려, 탭마다 구독하면 오갈 때마다 다시 받는다.
 * 열지 않은 사람은 읽지 않고, 학기·계정이 바뀌면 이전 값은 렌더 중 파생으로 즉시 버린다.
 */
export function useApplicantSources({ scope, sid, tab, shown, canEdit }: Params): ApplicantSources {
  const needed = scope !== null && (tab === "신청" || (tab === "배치" && canEdit));
  const [visit, setVisit] = useState({ scope, tab, opened: false, version: 0 });
  const readKey = scope !== null && visit.scope === scope && (needed || visit.opened) ? `${scope}/${visit.version}` : null;
  const { errors, fail, ok } = useLoadErrors(readKey ?? "");
  const failed = Object.keys(errors).length > 0;

  // version을 되돌리지 않아, 떠났던 학기로 돌아와도 해제 전의 값을 새 구독에 재사용하지 않는다.
  if (visit.scope !== scope) {
    setVisit({ scope, tab, opened: false, version: visit.version + 1 });
  } else if (visit.tab !== tab) {
    // 읽기에 실패한 채로 탭을 다시 열면 한 번 더 읽는다.
    const keep = visit.opened && !(needed && failed);
    setVisit({ ...visit, tab, version: keep ? visit.version : visit.version + 1 });
  } else if (needed && shown && !visit.opened) {
    setVisit({ ...visit, opened: true });
  }

  const [values, setValues] = useState<Values>(NO_VALUES);
  useEffect(() => {
    if (readKey === null) return;
    let active = true;
    const receive = (name: "classes" | "staff" | "private", next: Partial<Values>) => {
      if (!active) return;
      setValues((current) => ({ ...(current.key === readKey ? current : null), ...next, key: readKey }));
      ok(name);
    };
    const failure = (name: string) => (error: Error) => { if (active) fail(name)(error); };
    const year = sid.split("-")[0]; // "2026-1" → classes/2026
    const unsubs = [
      subscribeClassesByYear(year, (classes) => receive("classes", { classes }), failure("classes")),
      subscribeStaffByYear(year, (staff) => receive("staff", { staff }), failure("staff")),
    ];
    // 🔒 신청 상세는 행정 계열만 읽을 수 있다(Rules). 조회 전용 역할에서는 구독하지 않는다.
    if (canEdit) unsubs.push(subscribeApplicationsPrivate(sid, (privateMap) => receive("private", { privateMap }), failure("private")));
    return () => {
      active = false;
      unsubs.forEach((unsubscribe) => unsubscribe());
      setValues(NO_VALUES);
    };
  }, [readKey, sid, canEdit, fail, ok]);

  const retry = useCallback(() => setVisit((current) => ({ ...current, version: current.version + 1 })), []);
  const current = readKey !== null && values.key === readKey ? values : NO_VALUES;
  return {
    classes: current.classes ?? NO_CLASSES,
    staff: current.staff ?? NO_STAFF,
    privateMap: current.privateMap ?? NO_PRIVATE,
    privateReady: current.privateMap !== undefined,
    loading: !errors.classes && !errors.staff && !(current.classes && current.staff),
    errors,
    retry,
  };
}
