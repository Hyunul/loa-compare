import { afterEach, expect, test, vi } from 'vitest';
import { ApiError, LostArk } from '@/lib/lostark.ts';
import raws from '../data/demo_raw.json';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
const client = (h: Handler, perMinute?: number) => new LostArk('t', { perMinute, send: (async (u: string, i: RequestInit) => h(u, i)) as typeof fetch });
const status = (p: Promise<unknown>) => p.then(() => 200, (e: ApiError) => e.status);
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

test('같은 캐릭터는 동시에 불러도 한 번만 조회하고, 3분 뒤에 다시 받는다', async () => {
  vi.useFakeTimers();
  const seen: string[] = [], api = client(u => { seen.push(u); return Response.json(raws[0]); });
  await Promise.all([api.character('가/나'), api.character('가/나')]);
  await api.character('가/나');
  expect(seen).toHaveLength(1);
  expect(seen[0]).toContain('%2F');
  vi.advanceTimersByTime(180_001);
  await api.character('가/나');
  expect(seen).toHaveLength(2);
});

test.each([[401, 500], [403, 500], [429, 429], [503, 503], [404, 404], [500, 502], [302, 502]])('오픈 API의 %i는 %i로 알린다', async (from, to) => {
  const e: ApiError = await client(() => new Response(null, { status: from })).character('가나').then(() => null, e => e);
  expect(e.status).toBe(to);
  expect(e.message).not.toContain('bearer');
});

test('연결 실패와 깨진 응답은 502', async () => {
  expect(await status(client(() => { throw new Error('net'); }).character('가나'))).toBe(502);
  expect(await status(client(() => new Response('<html>')).character('가나'))).toBe(502);
});

test('분당 한도를 넘으면 보내지 않고, 1분 뒤 다시 보낸다', async () => {
  vi.useFakeTimers();
  const api = client(() => Response.json(raws[0]), 1);
  await api.character('가나');
  expect(await status(api.character('다라'))).toBe(429);
  vi.advanceTimersByTime(60_001);
  expect(await status(api.character('다라'))).toBe(200);
});

test('거래소 시세를 끝 페이지까지 읽고 캐시한다', async () => {
  const gems = Array.from({ length: 12 }, (_, i) => [`${i + 1}레벨 ${i < 10 ? '광휘' : '성휘'}의 보석`, (i + 1) * 100]);
  const books = [['유물 원한 각인서', 128999], ['유물 예리한 둔기 각인서', 148993], ['유물 돌격대장 각인서', 0]];
  const seen: unknown[] = [], api = client((u, init) => {
    const b = JSON.parse(init.body as string), rows = b.CategoryCode === 210000 ? gems : books, at = (b.PageNo - 1) * 10;
    seen.push([init.method, new URL(u).pathname, b.CategoryCode, b.PageNo]);
    return Response.json({ PageNo: b.PageNo, PageSize: 10, TotalCount: rows.length, Items: rows.slice(at, at + 10).map(([Name, CurrentMinPrice]) => ({ Name, CurrentMinPrice })) });
  });
  const p = await api.prices();
  expect(await api.prices()).toBe(p);
  expect(seen).toEqual([['POST', '/markets/items', 210000, 1], ['POST', '/markets/items', 210000, 2], ['POST', '/markets/items', 40000, 1]]);
  expect(p.gems).toEqual(Object.fromEntries(gems.map(([, v], i) => [i + 1, v])));
  expect(p.books).toEqual({ 원한: 128999, '예리한 둔기': 148993 });
});

const character = async (name: string) => (await import('@/app/api/character/[name]/route.ts')).GET(new Request('http://x'), { params: Promise.resolve({ name }) });

test('예시 모드: 예시 캐릭터만 주고, 시세를 지어내지 않는다', async () => {
  vi.stubEnv('LOSTARK_JWT', '');
  const ok = await character(encodeURIComponent('별빛수선공'));
  expect([ok.status, ok.headers.get('cache-control')]).toEqual([200, 'public, max-age=0, s-maxage=180']);
  expect((await ok.json()).combatPower).toBeGreaterThan(0);
  for (const [name, code] of [['없는이름', 404], ['<script>', 400], ['%E0%A4%A', 400], ['가', 400]] as const) {
    const r = await character(name);
    expect([r.status, r.headers.get('cache-control')]).toEqual([code, 'no-store']);
  }
  expect((await (await import('@/app/api/prices/route.ts')).GET()).status).toBe(404);
  expect(await (await (await import('@/app/api/status/route.ts')).GET()).json()).toMatchObject({ demo: true, names: { length: 3 } });
});

test('키가 있으면 오픈 API로 조회하고 원정대를 레벨순으로 준다', async () => {
  vi.stubEnv('LOSTARK_JWT', 'bearer 비밀');
  const send = vi.fn(async (u: string, _: RequestInit) => Response.json(u.endsWith('/siblings')
    ? [{ CharacterName: '가나', ItemAvgLevel: '1,700.00' }, { CharacterName: '다라', ServerName: '실리안', CharacterClassName: '바드', ItemAvgLevel: '1,800.50' }] : raws[0]));
  vi.stubGlobal('fetch', send);
  expect((await character('아무개')).status).toBe(200);
  expect(send.mock.calls[0][1].headers).toMatchObject({ authorization: 'bearer 비밀' });
  const { GET } = await import('@/app/api/siblings/[name]/route.ts');
  expect(await (await GET(new Request('http://x'), { params: Promise.resolve({ name: '가나' }) })).json()).toEqual([
    { name: '다라', server: '실리안', cls: '바드', itemLevel: 1800.5 }, { name: '가나', server: '', cls: '', itemLevel: 1700 }]);
});
