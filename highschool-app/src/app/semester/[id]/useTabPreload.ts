"use client";

import { useEffect } from "react";
import { subscribeAllAttendance, subscribeArchiveLinks, subscribeCompletion } from "@/features/semester/db";
import { defaultAttendanceView } from "./attendanceView";

interface Params {
  /** 학기·계정이 담긴 읽기 범위. 권한을 확인하지 못했으면 null */
  scope: string | null;
  sid: string;
  tab: string;
  isMobileView: boolean;
  teamOverviewOnly: boolean;
}

const ignore = () => {};

/**
 * 탭이 그려지기 전에 그 탭이 읽을 자료를 학기 기본 자료와 함께 읽기 시작한다.
 * 값은 쓰지 않는다 — 읽기 엔진이 같은 경로의 구독끼리 값을 나누므로, 구독만 잡아 두면
 * 탭이 자기 구독을 열 때 바로 받는다. 표시·저장 잠금·오류 안내는 계속 탭이 맡는다.
 * 기본 자료가 있어야 경로가 정해지는 탭(커리큘럼의 팀, 주차별 체크의 주차)은 미리 읽지 않는다.
 */
export function useTabPreload({ scope, sid, tab, isMobileView, teamOverviewOnly }: Params): void {
  const target = scope === null ? null
    : tab === "아카이브" ? "archive"
    : tab === "출석" && defaultAttendanceView(isMobileView, teamOverviewOnly) === "grid" ? "attendance"
    : null;

  useEffect(() => {
    if (target === null) return;
    const unsubs = target === "archive"
      ? [subscribeArchiveLinks(sid, ignore, ignore)]
      : [
          subscribeAllAttendance(sid, "team", ignore, ignore),
          ...(teamOverviewOnly ? [] : [subscribeAllAttendance(sid, "training", ignore, ignore), subscribeCompletion(sid, ignore, ignore)]),
        ];
    return () => unsubs.forEach((unsubscribe) => unsubscribe());
  }, [scope, sid, target, teamOverviewOnly]);
}
