import type { Character, Line } from './types.ts';

export const n0 = (x: number) => Math.round(x).toLocaleString('ko-KR');
export const n2 = (x: number) => x.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 부호를 붙인 수 */
export const signed = (x: number, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
export const signed0 = (x: number) => signed(x, 0).replace(/\d+/, d => Number(d).toLocaleString('ko-KR'));
/** 만 단위로 줄인 골드 */
export const man = (x: number) => x < 1e4 ? n0(x) : (x / 1e4).toLocaleString('ko-KR', { maximumFractionDigits: x < 1e6 ? 1 : 0 }) + '만';
export function josa(w: string): string {
  const c = w.charCodeAt(w.length - 1) - 0xAC00;
  return c >= 0 && c < 11172 ? (c % 28 ? '이' : '가') : '이(가)';
}
/** 귀걸이1 → 귀걸이 1 */
export const slotName = (s: string) => s.replace(/(귀걸이|반지)([12])/, '$1 $2');
export const lineValueText = (l: Pick<Line, 'v' | 'pct'>) => l.pct ? l.v.toFixed(2) + '%' : n0(l.v);
export const who = (c: Character) => `${c.server} · ${c.cls}${c.title ? ' · ' + c.title : ''} · 아이템 레벨 ${n2(c.itemLevel)}`;
