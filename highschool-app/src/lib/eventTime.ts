/** DOM 이벤트의 상대 시각을 저장에 사용하는 Unix 밀리초로 변환한다. */
export function eventTimeMs({ timeStamp }: { timeStamp: number }): number {
  const origin = performance.timeOrigin;
  return Math.floor(timeStamp < origin ? origin + timeStamp : timeStamp);
}
