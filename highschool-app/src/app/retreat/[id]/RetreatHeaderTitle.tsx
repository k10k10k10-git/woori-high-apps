import { ArrowLeft } from "@phosphor-icons/react";
import type { Retreat } from "@/lib/types";

/** 행정·프로그램·현장 세 머리글이 함께 쓰는 돌아가기 단추와 수련회 이름. 휴대폰에서는 화살표와 이름만 남는다. */
export default function RetreatHeaderTitle({ retreat, onBack }: { retreat: Pick<Retreat, "name" | "year">; onBack: () => void }) {
  return <>
    <button type="button" onClick={onBack} className="retreat-back" aria-label="수련회 업무 선택으로 돌아가기">
      <ArrowLeft aria-hidden="true" size={18} /><span>업무 선택</span>
    </button>
    {!retreat.name.includes(String(retreat.year)) && <span className="tag tag-gray retreat-year">{retreat.year}년</span>}
    <h1 className="retreat-title">{retreat.name}</h1>
  </>;
}
