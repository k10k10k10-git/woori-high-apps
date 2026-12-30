import { WOORITEENS_ATTENDANCE_URL } from "./model";

/** 새친구 등록·고치기를 우리틴즈 출석부로 옮긴 뒤(2026-12-30) 바나바팀 화면에 늘 보이는 안내. */
export default function NewFriendMovedNotice() {
  return (
    <section role="note" aria-label="새친구 안내" className="mb-5 flex flex-col gap-3 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sky-900 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="font-semibold">새친구는 이제 우리틴즈 출석부에서 해요</p>
        <p className="mt-1 break-keep text-sm leading-6">접수, 1·2주차, 메모, 등록과 반 배정은 우리틴즈 출석부 › 목양 관리 › 새친구에서 적고 고쳐요(행정팀장·교역자 계정). 여기 있던 새친구는 모두 옮겼고, 이 화면에서는 지난 기록을 보기만 해요.</p>
      </div>
      <a className="btn-primary shrink-0 justify-center" href={WOORITEENS_ATTENDANCE_URL} target="_blank" rel="noreferrer">우리틴즈 출석부 열기 <span aria-hidden="true">↗</span></a>
    </section>
  );
}
