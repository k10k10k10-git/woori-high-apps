/** 구독 등록 중 발생한 오류도 일반 구독 오류와 같이 비동기로 전달한다. */
export function subscribeSafely(connect: () => () => void, onError: (error: Error) => void): () => void {
  try {
    return connect();
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    let active = true;
    queueMicrotask(() => { if (active) onError(error); });
    return () => { active = false; };
  }
}
