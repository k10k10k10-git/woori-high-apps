"use client";

import { ArrowDown, ArrowUp, CaretDown, Clock, MapPin, User } from "@phosphor-icons/react";
import {
  PROGRAM_ACTIVITY_TYPE_META,
  PROGRAM_OPERATION_MODE_META,
  PROGRAM_PARTICIPATION_MODE_META,
  programActivityType,
  programOperationMode,
  programParticipationMode,
  programPostReadiness,
} from "@/lib/programPreparation";
import type { RetreatProgramItem, RetreatProgramPost, RetreatProgramRole } from "@/lib/types";

const TEST_LABELS: Record<NonNullable<RetreatProgramPost["testStatus"]>, string> = {
  passed: "테스트 완료",
  notNeeded: "테스트 불필요",
  testing: "테스트 중",
  needed: "테스트 필요",
};

/** 진행 순서 한 줄. 편집 칸은 이 줄을 펼치면 바로 아래에 나온다. */
export function ProgramBlockSummary({ post, index, items, roles }: {
  post: RetreatProgramPost;
  index: number;
  items: RetreatProgramItem[];
  roles: RetreatProgramRole[];
}) {
  const readiness = programPostReadiness(post, items, roles);
  return (
    <summary className="program-run-sheet__open">
      <span className="program-run-sheet__number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
      <span className="program-run-sheet__copy">
        <strong>{post.name}</strong>
        <small>{PROGRAM_ACTIVITY_TYPE_META[programActivityType(post)].label} · {PROGRAM_OPERATION_MODE_META[programOperationMode(post)].label} · {PROGRAM_PARTICIPATION_MODE_META[programParticipationMode(post)]}</small>
      </span>
      <span className="program-run-sheet__signals">
        <span><Clock aria-hidden="true" size={14} />{post.duration?.trim() || "시간 미정"}</span>
        <span><MapPin aria-hidden="true" size={14} />{post.place?.trim() || "장소 미정"}</span>
        <span><User aria-hidden="true" size={14} />담당 {readiness.roleCount || "미정"}</span>
      </span>
      <span className="program-run-sheet__readiness" data-ready={readiness.ready ? "true" : "false"}>
        {readiness.blocked ? "준비 막힘" : `${TEST_LABELS[post.testStatus ?? "needed"]} · 물품 ${readiness.itemCount}`}
      </span>
      <CaretDown className="program-card-caret" aria-hidden="true" size={17} weight="bold" />
    </summary>
  );
}

export function ProgramBlockOrder({ name, index, count, busy, onMove }: {
  name: string;
  index: number;
  count: number;
  busy: boolean;
  onMove: (direction: -1 | 1) => void;
}) {
  return (
    <div className="program-run-sheet__order" role="group" aria-label={`${name} 순서 변경`}>
      <button type="button" disabled={index === 0 || busy} onClick={() => onMove(-1)} aria-label={`${name} 한 칸 위로`}>
        <ArrowUp aria-hidden="true" size={16} weight="bold" />
      </button>
      <button type="button" disabled={index === count - 1 || busy} onClick={() => onMove(1)} aria-label={`${name} 한 칸 아래로`}>
        <ArrowDown aria-hidden="true" size={16} weight="bold" />
      </button>
    </div>
  );
}
