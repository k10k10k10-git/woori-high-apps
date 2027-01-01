// 옛 출석부를 닫는 서비스 워커. 옛 앱이 깔린 기기가 새 sw.js 를 받으면 스스로 켜져 저장된 화면을 지우고,
// 열려 있던 옛 화면을 안내로 바꾼 뒤 자기 자신도 지운다. 캐시도 요청 처리(fetch)도 두지 않는다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(close()));

async function close() {
  await Promise.all((await caches.keys()).map(name => caches.delete(name)));
  const pages = await self.clients.matchAll({ type: 'window' });
  const old = (await Promise.all(pages.map(async page => (await isNotice(page)) ? null : page))).filter(Boolean);
  await self.registration.unregister();
  // 기다리지 않는다: 새 화면의 요청은 이 작업이 끝나야 나갈 수 있어, 기다리면 서로 멈춘다.
  old.forEach(page => page.navigate('/').catch(() => {}));
}

/** 안내 쪽은 바로 대답한다. 1초 동안 대답이 없으면 옛 화면이다. */
function isNotice(page) {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => resolve(true);
    setTimeout(() => resolve(false), 1000);
    page.postMessage({ type: 'CLOSED?' }, [port2]);
  });
}
