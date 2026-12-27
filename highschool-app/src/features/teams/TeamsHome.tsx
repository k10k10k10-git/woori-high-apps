"use client";

import Link from "next/link";
import { ArrowRight, UsersThree } from "@phosphor-icons/react";
import LoginButton from "@/components/LoginButton";
import { useAuth } from "@/context/AuthContext";
import { SUNDAY_MINISTRY_TEAMS } from "@/features/portal/featureCatalog";
import { accessibleTeamKeys, membershipLabel } from "./teamModel";
import { TeamAccessState } from "./TeamAccessState";
import { canAccessArea } from "@/features/portal/accessPolicy";

export default function TeamsHome() {
  const { user, loading, roles, teamMemberships, signIn, roleError } = useAuth();
  if (loading) return <main className="team-first-state" role="status">팀 목록을 불러오는 중입니다…</main>;
  if (!user) return <main className="team-first-state"><p>로그인이 필요합니다.</p><LoginButton signIn={signIn} /></main>;
  if (roleError) return <TeamAccessState allowed>{null}</TeamAccessState>;

  const keys = accessibleTeamKeys(roles, teamMemberships);
  // 모든 팀의 권한이 같으면 줄마다 되풀이하지 않고 제목 옆에 한 번만 적는다.
  const labels = SUNDAY_MINISTRY_TEAMS.map((team) => keys.includes(team.key) ? membershipLabel(teamMemberships[team.key]) : "권한 필요");
  const sharedLabel = keys.length > 0 && labels.every((label) => label === labels[0]) ? labels[0] : null;
  const hasApprovedRole = canAccessArea("home", roles);

  return <main className="team-first-page">
    <header className="team-first-page-header">
      <div><h1>사역팀</h1><p>팀을 선택해 학기 명단과 출석, 주일 업무를 이어가세요.</p></div>
      <span className="team-first-count">{SUNDAY_MINISTRY_TEAMS.length}개 팀{sharedLabel && ` · ${sharedLabel}`}</span>
    </header>
    {keys.length === 0 && <section className="team-first-empty is-compact"><UsersThree size={24} aria-hidden="true" /><h2>{hasApprovedRole ? "담당 팀 연결이 필요합니다" : "접근 승인이 필요합니다"}</h2><p>{hasApprovedRole ? "사용할 수 있는 역할은 확인됐지만 이 계정에 담당 팀이 연결되지 않았습니다." : "로그인은 완료됐지만 사용할 역할과 담당 팀이 아직 연결되지 않았습니다."}</p><p>교역자 또는 통합관리자에게 로그인 이메일과 담당 팀 이름을 알려 주세요. 담당자가 운영센터의 계정·권한에서 확인할 수 있습니다.</p><Link className="btn-secondary" href="/library/help#access">승인·팀 연결 방법 보기</Link><Link className="btn-secondary" href="/help/feedback">연결 문제 문의하기</Link></section>}
      <section className="panel wide-rows" aria-label="전체 팀 목록"><div className="row-list team-directory">
        {SUNDAY_MINISTRY_TEAMS.map((team, index) => <Link key={team.key} href={`/teams/${team.key}`} prefetch={keys.includes(team.key) ? undefined : false} className="row-item">
          <span className="team-directory-mark" aria-hidden="true">{team.label.slice(0, 1)}</span>
          <span className="row-text"><h2>{team.label}</h2><small>{team.status === "planned" ? "상시 운영 화면은 준비 중입니다. 연결된 학기의 명단과 기록은 팀 안에서 확인할 수 있습니다." : team.hint}</small></span>
          {(team.status === "planned" || !sharedLabel) && <span className="team-directory-tags">{team.status === "planned" && <span className="tag tag-gray">기획 중</span>}{!sharedLabel && <span className={`tag ${keys.includes(team.key) ? "tag-green" : "tag-gray"}`}>{labels[index]}</span>}</span>}
          <ArrowRight size={18} className="row-arrow" aria-hidden="true" />
        </Link>)}
      </div>
      </section>
  </main>;
}
