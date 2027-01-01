"use client";

import { useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import type { MinistryRoles } from "./accessPolicy";
import type { TeamMemberships } from "@/features/teams/teamModel";

/** 지금 연 화면의 첫 읽기가 먼저 나가도록 잠깐 비켜 준다. */
const START_DELAY_MS = 300;

/** 로그인이 확인되면 메뉴 첫 화면의 목록을 미리 받아 둔다. 실제 화면을 그리는 문서에만 둔다(바깥 틀에는 두지 않는다). */
export default function TabWarmer() {
  const { user, loading, roleError, roles, teamMemberships } = useAuth();
  const uid = user?.uid;
  const access = JSON.stringify([roles, teamMemberships]);

  useEffect(() => {
    if (!uid || loading || roleError) return;
    let stop = () => {}, active = true;
    const timer = setTimeout(() => {
      void import("./warmTabSources").then(({ warmTabSources }) => {
        if (active) stop = warmTabSources(...JSON.parse(access) as [MinistryRoles, TeamMemberships]);
      }).catch(() => {}); // 미리 받기는 보조다. 실패해도 화면은 스스로 읽는다.
    }, START_DELAY_MS);
    return () => { active = false; clearTimeout(timer); stop(); };
  }, [uid, loading, roleError, access]);

  return null;
}
