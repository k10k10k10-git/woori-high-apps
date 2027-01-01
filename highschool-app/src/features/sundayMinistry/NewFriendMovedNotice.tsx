import { WOORITEENS_NEWCOMERS_URL } from "./model";

/** 새친구 등록·고치기를 우리틴즈 출석부로 옮긴 뒤(2026-12-30) 바나바팀 화면에 늘 보이는 안내. */
export default function NewFriendMovedNotice() {
  return (
    <section role="note" aria-label="새친구 안내" className="mb-5 flex flex-col gap-3 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sky-800 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="font-semibold">새친구는 이제 우리틴즈 출석부에서 해요</p>
        <p className="mt-1 break-keep text-sm leading-6">여기 있던 새친구는 모두 옮겼어요. 접수, 1·2주차, 메모, <span className="whitespace-nowrap">반 배정</span>은 출석부의 <span className="whitespace-nowrap">새친구 메뉴</span>에서 적어요. 메뉴가 <span className="whitespace-nowrap">안 보이면</span> 행정팀장에게 말해 주세요.</p>
      </div>
      <a className="btn-primary shrink-0 justify-center" href={WOORITEENS_NEWCOMERS_URL} target="_blank" rel="noreferrer">우리틴즈 새친구 열기 <span aria-hidden="true">↗</span></a>
    </section>
  );
}
