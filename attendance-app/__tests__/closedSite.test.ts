import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import firebaseConfig from '../firebase.json';

const folder = new URL('../closed/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder), 'utf8');

/** closed/sw.js 를 가짜 브라우저에서 켠다. 안내 쪽은 물으면 대답하고, 옛 화면은 대답하지 않는다. */
async function activate() {
  const stored = new Set(['woori-att-1', 'workbox-old']);
  const page = (answers: boolean) => ({
    navigate: vi.fn(async () => null),
    postMessage: (_message: unknown, [port]: MessagePort[]) => { if (answers) port.postMessage('closed'); },
  });
  const notice = page(true);
  const old = page(false);
  const unregister = vi.fn(async () => true);
  const skipWaiting = vi.fn(async () => undefined);
  const events = new Map<string, (event: { waitUntil: (work: Promise<unknown>) => void }) => void>();
  const channels: MessageChannel[] = [];
  vm.runInNewContext(read('sw.js'), {
    self: {
      addEventListener: (name: string, run: () => void) => events.set(name, run),
      skipWaiting,
      registration: { unregister },
      clients: { matchAll: async () => [notice, old] },
    },
    caches: { keys: async () => [...stored], delete: async (name: string) => stored.delete(name) },
    MessageChannel: class extends MessageChannel { constructor() { super(); channels.push(this); } },
    setTimeout: (run: () => void) => setTimeout(run, 50),
  });
  const work: Promise<unknown>[] = [];
  const event = { waitUntil: (one: Promise<unknown>) => { work.push(one); } };
  events.get('install')!(event);
  events.get('activate')!(event);
  await Promise.all(work);
  channels.forEach(channel => channel.port1.close());
  return { stored, notice, old, unregister, skipWaiting, events: [...events.keys()] };
}

describe('닫은 옛 출석부', () => {
  it('어느 주소로 들어와도 안내 한 쪽이 나오고, 기기에 저장되지 않는다', () => {
    expect(firebaseConfig.hosting).toEqual({
      public: 'closed',
      headers: [{ source: '**', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] }],
      rewrites: [{ source: '**', destination: '/index.html' }],
    });
    expect(readdirSync(folder).sort()).toEqual(['index.html', 'sw.js']);
  });

  it('안내에는 우리틴즈 출석부 링크 하나만 있고 바깥 파일을 부르지 않는다', () => {
    const page = read('index.html');
    expect(page).toContain('우리틴즈 출석부로 옮겼어요');
    expect([...page.matchAll(/(?:href|src)="([^"]*)"/g)].map(match => match[1])).toEqual(['data:,', 'https://attend.wooriteens.com']);
  });

  it('새 서비스 워커가 저장된 화면과 자기 자신을 지우고, 열려 있던 옛 화면만 안내로 바꾼다', async () => {
    const result = await activate();
    expect(result.skipWaiting).toHaveBeenCalledOnce();
    expect([...result.stored]).toEqual([]);
    expect(result.unregister).toHaveBeenCalledOnce();
    expect(result.old.navigate).toHaveBeenCalledExactlyOnceWith('/');
    expect(result.notice.navigate).not.toHaveBeenCalled();
    expect(result.events.sort()).toEqual(['activate', 'install']);
  });
});
