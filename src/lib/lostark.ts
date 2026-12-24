/* 오픈 API 호출: 분당 100회 한도를 지키고, 같은 캐릭터는 캐시로 답한다.
 * 캐시와 호출 제한은 서버 인스턴스마다 따로 동작한다. 인스턴스 사이의 중복 호출은 CDN 캐시(api.ts)가 줄인다. */
import type { Raw } from './parser.ts';
import type { Prices } from './types.ts';

const BASE = 'https://developer-lostark.game.onstove.com';
const FILTERS = 'profiles+equipment+avatars+combat-skills+engravings+arkpassive+arkgrid';
const GEMS = 210000, BOOKS = 40000;   // 거래소 분류 코드 (GET /markets/options)
const TTL = 180_000, PRICE_TTL = 600_000, MAX_ITEMS = 2000;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export class LostArk {
  private headers: Record<string, string>;
  private limit: number;
  private send: typeof fetch;
  private calls: number[] = [];
  private cache = new Map<string, { at: number; data: unknown }>();
  private pending = new Map<string, Promise<unknown>>();
  private blockedUntil = 0;
  private priced: { at: number; data: Prices } | null = null;

  constructor(token: string, { perMinute = 90, send = fetch }: { perMinute?: number; send?: typeof fetch } = {}) {
    this.headers = { authorization: `bearer ${token}`, accept: 'application/json' };
    this.limit = perMinute;
    this.send = send;
  }

  private take() {
    const now = Date.now();
    this.calls = this.calls.filter(t => now - t <= 60_000);
    if (now < this.blockedUntil || this.calls.length >= this.limit) throw new ApiError(429, '지금 조회가 몰려 있습니다. 1분 뒤에 다시 시도해 주세요.');
    this.calls.push(now);
  }

  /** body가 있으면 POST로 보낸다(거래소 검색). 캐시는 경로와 본문을 합쳐 구분하고, 동시에 온 같은 요청은 한 번만 나간다. */
  private get(path: string, body?: object): Promise<unknown> {
    const key = path + (body ? JSON.stringify(body) : ''), hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.data);
    let p = this.pending.get(key);
    if (!p) {
      p = this.request(path, body).then(data => {
        this.cache.delete(key);
        this.cache.set(key, { at: Date.now(), data });
        if (this.cache.size > MAX_ITEMS) this.cache.delete(this.cache.keys().next().value!);
        return data;
      }).finally(() => this.pending.delete(key));
      this.pending.set(key, p);
    }
    return p;
  }

  private async request(path: string, body?: object): Promise<unknown> {
    this.take();
    let r: Response;
    try {
      r = await this.send(BASE + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
        headers: body ? { ...this.headers, 'content-type': 'application/json' } : this.headers,
        redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    } catch { throw new ApiError(502, '로스트아크 서버에 연결하지 못했습니다.'); }
    if (r.status === 429) {
      this.blockedUntil = Date.now() + 60_000;
      throw new ApiError(429, '로스트아크 API 한도에 걸렸습니다. 1분 뒤에 다시 시도해 주세요.');
    }
    if (r.status === 401 || r.status === 403) throw new ApiError(500, '서버의 API 키가 올바르지 않습니다. LOSTARK_JWT를 확인해 주세요.');
    if (r.status === 503) throw new ApiError(503, '로스트아크가 점검 중입니다.');
    if (r.status === 404) return null;
    if (r.status !== 200) throw new ApiError(502, `로스트아크 API가 오류를 돌려줬습니다(${r.status}).`);
    try { return await r.json(); } catch { throw new ApiError(502, '로스트아크 API 응답을 읽지 못했습니다.'); }
  }

  async character(name: string): Promise<Raw> {
    const data = await this.get(`/armories/characters/${encodeURIComponent(name)}?filters=${FILTERS}`) as Raw | null;
    if (!data?.ArmoryProfile) throw new ApiError(404, '캐릭터를 찾지 못했습니다. 이름을 확인해 주세요.');
    return data;
  }

  async siblings(name: string): Promise<Raw[]> {
    const data = await this.get(`/characters/${encodeURIComponent(name)}/siblings`);
    return Array.isArray(data) ? data : [];
  }

  /** 거래소 한 분류의 품목 이름 → 현재 최저가. 매물이 없는 품목은 뺀다. */
  private async market(code: number, filters: object = {}): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    for (let page = 1; page <= 20; page++) {
      const data = await this.get('/markets/items', { CategoryCode: code, PageNo: page, Sort: 'GRADE', SortCondition: 'ASC', ...filters }) as Raw | null;
      const items: Raw[] = data?.Items || [];
      for (const { Name, CurrentMinPrice: price } of items) if (price) out.set(Name, Math.min(price, out.get(Name) ?? price));
      if (!items.length || page * (data?.PageSize || 10) >= (data?.TotalCount || 0)) break;
    }
    return out;
  }

  /** 스펙업 비용 계산에 쓰는 시세. 보석은 레벨, 유물 각인서는 각인 이름으로 찾는다. */
  async prices(): Promise<Prices> {
    if (this.priced && Date.now() - this.priced.at < PRICE_TTL) return this.priced.data;
    const gems = await this.market(GEMS), books = await this.market(BOOKS, { ItemGrade: '유물' });
    const data: Prices = { at: Math.floor(Date.now() / 1000), gems: {}, books: {} };
    for (const [n, v] of gems) { const m = /^(\d+)레벨 .*보석$/.exec(n); if (m) data.gems[Number(m[1])] = v; }
    for (const [n, v] of books) { const m = /^유물 (.+) 각인서$/.exec(n); if (m) data.books[m[1]] = v; }
    this.priced = { at: Date.now(), data };
    return data;
  }
}
