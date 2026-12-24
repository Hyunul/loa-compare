/* 로아 저울 계산 엔진 — 로스트아크 2부(2026-12-23 업데이트 이후) 자료만 사용
 *
 * 전투력의 절대값은 계산하지 않는다. 동료·카드처럼 오픈 API에 없는 값도 전투력에 들어가기 때문이다.
 *     예상 전투력 = 현재 전투력 × index(바꾼 상태) / index(현재 상태)
 *   API에 없는 값은 분자·분모에 똑같이 들어 있으므로 약분된다.
 *
 * 수치표: 2부 전투정보실 툴팁에서 읽은 값. (보간)이라고 적은 것만 관측값 사이를 이은 값이다.
 * 계수:   2부 표본(tests/samples.csv)을 회귀한 값. python tools/fit.py 로 다시 구할 수 있다.
 */
import type { Core, Engraving, Gear, Gem, Grid, Line, Parsed, Prices } from './types.ts';

type Table = Record<number, number>;
type Pair = [number, number];

export const SLOTS = ['무기', '완갑', '투구', '견갑', '상의', '하의', '장갑', '허리띠',
  '성물', '인장', '목걸이', '귀걸이1', '귀걸이2', '반지1', '반지2', '팔찌'];
export const REFINE_SLOTS = ['무기', '완갑', '투구', '견갑', '상의', '하의', '장갑'];
export const RELIC_SLOTS = ['성물', '인장'];                       // 보구: 마력 효과가 장신구의 3배
export const INFUSE_SLOTS = ['성물', '인장', '목걸이', '귀걸이1', '귀걸이2', '반지1', '반지2', '팔찌'];
export const WEAPON_SLOTS = ['무기', '완갑', '성물', '인장'];      // 기본 효과가 무기 공격력인 부위

export const T: {
  amp: Table; main: Table; weapon: Table; gem: Record<number, Pair>; grid: Record<string, number>;
  line: Record<string, { acc: number[]; relic: number[] }>; ampPerPercent: number; innate: { main: number; pct: number };
} = {
  // 재련 단계 → 공격 증폭력. 방어구는 1/3. 1~3, 6, 7, 13단계만 보간
  amp: { 0: 0, 4: 288, 5: 364, 8: 601, 9: 683, 10: 767, 11: 849, 12: 939, 14: 1119, 15: 1211, 16: 1329, 17: 1449,
    18: 1572, 19: 1700, 20: 1830, 21: 1990, 22: 2155, 23: 2324, 24: 2499, 25: 2679 },
  // 아이템 레벨 → 기본 효과 (투구 / 무기 툴팁. 다른 부위도 같은 비율로 오른다)
  main: { 1720: 116129, 1725: 119421, 1750: 137335, 1755: 141228, 1765: 149348, 1770: 153581, 1785: 167016, 1790: 171750,
    1795: 176618, 1800: 181625, 1815: 197512, 1820: 203111, 1825: 208870 },
  weapon: { 1720: 83451, 1725: 85817, 1750: 98689, 1785: 120018, 1790: 123420, 1795: 126919, 1800: 130516, 1810: 138021,
    1815: 141933, 1820: 145957, 1865: 187707 },
  // 보석 레벨 → [피해량 %, 기본 공격력 %]. 5, 7~12레벨 관측, 6레벨과 4레벨 이하는 보간
  gem: { 1: [8, 0], 2: [12, .05], 3: [16, .1], 4: [20, .2], 5: [24, .3], 6: [28, .45], 7: [32, .6],
    8: [36, .8], 9: [40, 1], 10: [44, 1.2], 11: [48, 1.4], 12: [50, 1.6] },
  grid: { '공격력': 6.5 / 120, '추가 피해': 9.7 / 120, '보스 피해': 13 / 120 },   // 젬 레벨당 %
  // 마력 주입 옵션의 위상 1단계 수치 [최상급, 상급, 중급, 하급, 최하급] (실제 응답)
  line: { '스킬 위력': { acc: [.5, .37, .18, .15, .11], relic: [1.5, 1.11, .56, .45, .33] }, '스킬 피해': { acc: [.5, .37, .14, .11, .08], relic: [1.5, 1.11, .4, .32, .24] },
    '기본 공격력': { acc: [1080, 570, 280, 230, 170], relic: [3250, 1730, 860, 690, 520] }, '힘 / 민첩 / 지능': { acc: [5670, 2830, 1410, 1130, 850], relic: [17000, 8500, 4250, 3400, 2550] } },
  ampPerPercent: 140,                                       // 공격 증폭력 140 = 기본 공격력 1%
  innate: { main: 66600, pct: .5 },                         // 장비 밖 힘·민첩·지능(캐릭터 70명의 기본 공격력에서 역산한 중앙값), 기본 공격력 % (표본 평균)
};
/* 계수 [값, 표준오차]. 툴팁에 적힌 효과가 전투력에 몇 배로 들어가는지를 뜻한다. 1이면 적힌 그대로. */
type Term = 'base' | 'atk' | 'sp' | 'sd' | 'dmg' | 'gem' | 'eng' | 'core' | 'esther';
export const COEF: Record<Term, Pair> = { base: [1, .06], atk: [1, .3], sp: [1.21, .06], sd: [1, .1], dmg: [1, .25], gem: [1.57, .13], eng: [1, .17], core: [1, .17], esther: [.069, .007] };
const TERMS = Object.keys(COEF) as Term[];
export const MIN_CP = 3000;                                        // 이보다 낮은 전투력은 표본이 없어 검증하지 못했다

function interp(table: Table, x: number): number {
  const ks = Object.keys(table).map(Number).sort((a, b) => a - b);
  if (x <= ks[0]) return table[ks[0]] * (table === T.amp ? 1 : Math.exp((x - ks[0]) * .0056));
  const last = ks[ks.length - 1];
  if (x >= last) return table[last] * (table === T.amp ? 1 : Math.exp((x - last) * .0056));
  const i = ks.findIndex(k => k > x), a = ks[i - 1], b = ks[i], t = (x - a) / (b - a);
  return table === T.amp ? table[a] + (table[b] - table[a]) * t
    : Math.exp(Math.log(table[a]) + (Math.log(table[b]) - Math.log(table[a])) * t);
}
export const ampAt = (slot: string, lv: number) => interp(T.amp, lv) / (WEAPON_SLOTS.includes(slot) ? 1 : 3);
export const phaseBase = (slot: string, n: number) => (RELIC_SLOTS.includes(slot) ? .2333 : .0778) * Math.max(0, n - 1); // (관측)
export const topLine = (slot: string, n: number) => (RELIC_SLOTS.includes(slot) ? 3 : 1) * (.425 + .075 * n);            // 최상급 (관측)
export const highLine = (slot: string, n: number) => (RELIC_SLOTS.includes(slot) ? 3 : 1) * (.315 + .055 * n);           // 상급 (관측)

export const RANKS = ['최상급', '상급', '중급', '하급', '최하급'], LINE_KINDS = Object.keys(T.line), isPct = (k: string) => k.startsWith('스킬');
/* 옵션의 고정 수치. 위상 1단계 값 × (0.85 + 0.15 × 위상)을 버림한다 (관측 154개 조합과 모두 일치). 표에 없는 옵션은 null */
export function lineValue(slot: string, n: number, k: string, rank?: string | null): number | null {
  const b = T.line[k]?.[RELIC_SLOTS.includes(slot) ? 'relic' : 'acc'][RANKS.indexOf(rank ?? '')], q = isPct(k) ? 100 : 1;
  return b == null ? null : Math.floor(b * (17 + 3 * n) / 20 * q + 1e-6) / q;
}

// 코어: 17P 이후 1P마다 0.16%(툴팁), 유물→고대는 1.35%(표본 회귀). 17P 미만은 툴팁 수치의 대표값이며 검증 전
export function corePct(c: Pick<Core, 'grade' | 'point'>): number {
  const p = c.point;
  if (p < 10) return 0;
  if (p < 14) return .5;
  if (p < 17) return 1;
  return 2.2 + (c.grade === '고대' ? 1.35 : 0) + .16 * (Math.min(p, 20) - 17);
}
// 혼돈의 별 '무기' 코어: 무기 공격력을 직접 올린다 (툴팁)
function weaponCore(cores: Core[]) {
  const c = cores.find(x => x.name === '무기'), p = c ? c.point : 0, anc = c && c.grade === '고대';
  if (p < 10) return { flat: 0, pct: 0 };
  return { flat: 1300 + (p >= 17 ? (anc ? 3900 : 2600) : 0), pct: (p >= 14 ? .75 : 0) + (p >= 17 ? (anc ? 2.25 : 1.5) + .23 * (Math.min(p, 20) - 17) : 0) };
}

const sum = <X>(xs: readonly X[], f: (x: X) => number | undefined) => xs.reduce((a, x) => a + (f(x) || 0), 0);
const lineSum = (lines: Line[] | null | undefined, key: string, pct: boolean) => sum((lines || []).filter(l => l.k === key && !!l.pct === pct), l => l.v);

/* 상태를 성장 요소별 묶음으로 나눈다. index()는 묶음을 섞어 받을 수 있어 요인 분해에 쓴다. */
export const GROUPS = ['gear', 'refine', 'infusion', 'gems', 'engraving', 'grid', 'esther'] as const;
export type GroupKey = typeof GROUPS[number];
export const LABEL: Record<GroupKey, string> = { gear: '장비·연마', refine: '재련', infusion: '마력 주입', gems: '보석',
  engraving: '각인', grid: '아크 그리드', esther: '에스더 무기' };

type State = Pick<Parsed, 'gear' | 'gems' | 'engravings' | 'grid' | 'avatarPct'>;
export interface Groups {
  gear: { list: Gear[]; avatar: number }; refine: Gear[]; infusion: Gear[]; gems: Gem[]; engraving: Engraving[]; grid: Grid; esther: number;
}
export function groups(c: State): Groups {
  return {
    gear: { list: c.gear, avatar: c.avatarPct || 0 }, refine: c.gear, infusion: c.gear, gems: c.gems,
    engraving: c.engravings, grid: c.grid, esther: c.gear.some(x => x.grade === '에스더') ? 1 : 0,
  };
}

export function baseAttack(g: Groups): number {
  const core = weaponCore(g.grid.cores);
  const w = (sum(g.gear.list, x => x.weaponAtk * (1 + (x.bonus || 0) / 100)) + core.flat)
    * (1 + (sum(g.gear.list, x => lineSum(x.hone_lines, '무기 공격력', true)) + core.pct) / 100);
  const m = (sum(g.gear.list, x => x.mainStat) + sum(g.infusion, x => lineSum(x.infusion && x.infusion.lines, '힘 / 민첩 / 지능', false)) + T.innate.main) * (1 + g.gear.avatar / 100);
  const flat = sum(g.gear.list, x => lineSum(x.hone_lines, '기본 공격력', false))
    + sum(g.infusion, x => lineSum(x.infusion && x.infusion.lines, '기본 공격력', false));
  const pct = T.innate.pct + sum(g.gems, x => T.gem[x.level][1]) + sum(g.infusion, x => x.infusion ? x.infusion.base : 0);
  return (Math.sqrt(m * w / 6) + flat) * (1 + pct / 100) * (1 + sum(g.refine, x => x.amp) / T.ampPerPercent / 100);
}

/* 장비 한 부위가 가진 효과. level은 아이템 레벨, step은 재련·위상 단계에 딸린 것 */
export interface Section { title: string; lines: Line[] }
export function effects(g?: Gear): { level: Section[]; step: Section[] } {
  if (!g) return { level: [], step: [] };
  const sec = (title: string, lines: Line[]): Section => ({ title, lines: lines.filter(l => l.v) }), inf = g.infusion;
  return {
    level: [sec('기본 효과', [{ k: '무기 공격력', v: g.weaponAtk, pct: false }, { k: '힘·민첩·지능', v: g.mainStat, pct: false }, { k: '장비 기본 효과', v: g.bonus, pct: true }]),
      sec(`연마 ${g.honing}단계`, g.hone_lines)].filter(s => s.lines.length),
    step: [...(g.refine != null ? [sec(`재련 ${g.refine}단계`, [{ k: '공격 증폭력', v: g.amp, pct: false }])] : []),
      ...(inf ? [sec(`위상 ${inf.phase}단계`, [{ k: '기본 공격력', v: inf.base, pct: true }]), sec('마력 주입 효과', inf.lines)] : [])],
  };
}

/* 전투력의 로그를 항목별로 나눈 값. 모두 더하면 ln(index) */
const ln = (p: number) => Math.log(1 + p / 100);
export function terms(g: Groups): Record<Term, number> {
  const inf = (key: string) => sum(g.infusion, x => lineSum(x.infusion && x.infusion.lines, key, true));
  const fx = (k: string) => ln((g.grid.effects[k] || 0) * T.grid[k]);
  return {
    base: Math.log(baseAttack(g)), atk: fx('공격력'), sp: ln(inf('스킬 위력')), sd: ln(inf('스킬 피해')),
    dmg: fx('추가 피해') + fx('보스 피해'), gem: sum(g.gems, x => ln(T.gem[x.level][0])) / 11,
    eng: sum(g.engraving, e => e.books + e.slot) * Math.log(1 + .0075 / 1.17),   // 단계마다 0.75%p (툴팁)
    core: sum(g.grid.cores.filter(c => c.name !== '무기'), c => ln(corePct(c))), esther: g.esther,
  };
}
export const lnIndex = (g: Groups) => { const t = terms(g); return TERMS.reduce((a, k) => a + COEF[k][0] * t[k], 0); };

export interface Prediction { cp: number; gain: number; pct: number; lo: number; hi: number }
export function predict(before: Parsed, after: Parsed): Prediction {
  const p = terms(groups(before)), q = terms(groups(after));
  let d = 0, v = 0;
  for (const k of TERMS) { const x = q[k] - p[k]; d += COEF[k][0] * x; v += (COEF[k][1] * x) ** 2; }
  const e = 1.645 * Math.sqrt(v), at = (x: number) => before.combatPower * Math.exp(x);     // 계수 오차만 반영한 90% 구간
  return { cp: at(d), gain: at(d) - before.combatPower, pct: (Math.exp(d) - 1) * 100, lo: at(d - e), hi: at(d + e) };
}

/* A→B 차이를 요소별로 분해. 바꾸는 순서에 따라 몫이 달라지므로 정순·역순 평균을 쓴다.
 * 식으로 설명되지 않는 나머지는 hidden(동료·카드 등)으로 따로 보인다. */
export interface Part { key: GroupKey; label: string; ln: number; pct: number }
export function explain(a: Parsed, b: Parsed): { parts: Part[]; hidden: { ln: number; pct: number }; total: number } {
  const A = groups(a), B = groups(b), out = Object.fromEntries(GROUPS.map(k => [k, 0])) as Record<GroupKey, number>;
  for (const order of [GROUPS, [...GROUPS].reverse()]) {
    const cur = { ...A }; let prev = lnIndex(cur);
    for (const k of order) { Object.assign(cur, { [k]: B[k] }); const now = lnIndex(cur); out[k] += (now - prev) / 2; prev = now; }
  }
  const total = Math.log(b.combatPower / a.combatPower);
  const known = sum(GROUPS, k => out[k]);
  return { parts: GROUPS.map(k => ({ key: k, label: LABEL[k], ln: out[k], pct: (Math.exp(out[k]) - 1) * 100 })),
    hidden: { ln: total - known, pct: (Math.exp(total - known) - 1) * 100 }, total };
}

/* ── 상태 편집 ── 모두 새 객체를 돌려준다 */
const clone = <X>(o: X): X => JSON.parse(JSON.stringify(o));
export const maxLevel = (g: Pick<Gear, 'slot' | 'grade' | 'itemLevel'>) => Math.max(g.slot === '무기' && g.grade === '에스더' ? 1865 : 1825, g.itemLevel);
/* 범위를 벗어나면 받은 객체를 그대로 돌려준다 */
export const edit = {
  refine<C extends Parsed>(c: C, slot: string, lv: number): C {
    const n = clone(c), g = n.gear.find(x => x.slot === slot);
    if (!g || g.refine == null || lv < 0 || lv > 25) return c;
    g.refine = lv; g.amp = Math.round(ampAt(slot, lv)); return n;
  },
  itemLevel<C extends Parsed>(c: C, slot: string, lv: number): C {
    const n = clone(c), g = n.gear.find(x => x.slot === slot);
    if (!g || lv < 1600 || lv > maxLevel(g)) return c;
    const key = WEAPON_SLOTS.includes(slot) ? 'weapon' : 'main', f = key === 'weapon' ? 'weaponAtk' : 'mainStat';
    g[f] = Math.round(g[f] * interp(T[key], lv) / interp(T[key], g.itemLevel)); g.itemLevel = lv; return n;
  },
  phase<C extends Parsed>(c: C, slot: string, n1: number): C {
    const n = clone(c), g = n.gear.find(x => x.slot === slot);
    if (!g || !INFUSE_SLOTS.includes(slot) || n1 < 1 || n1 > 11) return c;
    const old = g.infusion || { phase: 1, base: 0, lines: [] }, r = topLine(slot, n1) / topLine(slot, old.phase);
    g.infusion = { phase: n1, base: +phaseBase(slot, n1).toFixed(2),
      lines: old.lines.map(l => ({ ...l, v: lineValue(slot, n1, l.k, l.rank) ?? (l.pct ? +(l.v * r).toFixed(2) : Math.round(l.v * r)) })) };
    return n;
  },
  line<C extends Parsed>(c: C, slot: string, i: number, k: string, rank?: string): C {
    const n = clone(c), g = n.gear.find(x => x.slot === slot);
    if (!g || !INFUSE_SLOTS.includes(slot)) return c;
    g.infusion = g.infusion || { phase: 1, base: 0, lines: [] };
    while (g.infusion.lines.length < 3) g.infusion.lines.push({ k: '없음', v: 0, pct: true });
    const v = lineValue(slot, g.infusion.phase, k, rank);
    g.infusion.lines[i] = v == null ? { k: '없음', v: 0, pct: true } : { k, v, pct: isPct(k), rank }; return n;
  },
  gem<C extends Parsed>(c: C, i: number, lv: number): C { if (lv < 5 || lv > 12) return c; const n = clone(c); n.gems[i].level = lv; return n; },
  engraving<C extends Parsed>(c: C, i: number, f: 'books' | 'slot', v: number): C {
    if (v < 0 || v > (f === 'books' ? 4 : 7)) return c; const n = clone(c); n.engravings[i][f] = v; return n;
  },
  gridLevel<C extends Parsed>(c: C, k: string, v: number): C { if (v < 0 || v > 200) return c; const n = clone(c); n.grid.effects[k] = v; return n; },
  core<C extends Parsed>(c: C, i: number, v: number): C { if (v < 0 || v > 20) return c; const n = clone(c); n.grid.cores[i].point = v; return n; },
};

/* 한 단계씩 올렸을 때의 증가율을 모두 계산해 큰 순서로 돌려준다 (비용은 recommend가 붙인다) */
export interface Mat { gem?: number; book?: string }
export interface Step<C extends Parsed = Parsed> extends Prediction { label: string; detail: string; mat?: Mat; state: C }
export function nextSteps<C extends Parsed>(c: C): Step<C>[] {
  const out: Step<C>[] = [], push = (label: string, detail: string, n: C, mat?: Mat) => { if (n !== c) out.push({ label, detail, mat, state: n, ...predict(c, n) }); };
  for (const g of c.gear) {
    if (g.refine != null) push(`${g.slot} 재련`, `${g.refine} → ${g.refine + 1}단계`, edit.refine(c, g.slot, g.refine + 1));
    push(`${g.slot} 연마`, `Lv.${g.itemLevel} → ${g.itemLevel + 5}`, edit.itemLevel(c, g.slot, g.itemLevel + 5));
    if (g.infusion) push(`${g.slot} 위상`, `${g.infusion.phase} → ${g.infusion.phase + 1}단계`, edit.phase(c, g.slot, g.infusion.phase + 1));
  }
  c.gems.forEach((g, i) => push(`${g.skill} 보석`, `${g.level} → ${g.level + 1}레벨`, edit.gem(c, i, g.level + 1), { gem: g.level }));
  c.engravings.forEach((e, i) => {
    push(`${e.name} 각인서`, `${e.books} → ${e.books + 1}단계`, edit.engraving(c, i, 'books', e.books + 1), { book: e.name });
    push(`${e.name} 슬롯`, `Lv.${e.slot} → ${e.slot + 1}`, edit.engraving(c, i, 'slot', e.slot + 1));
  });
  c.grid.cores.forEach((k, i) => push(`${k.name} 코어`, `${k.point} → ${k.point + 1}P`, edit.core(c, i, k.point + 1)));
  return out.filter(x => x.pct > .0005).sort((a, b) => b.pct - a.pct);
}

/* 한 단계에 드는 골드. mat은 필요한 것({gem: 지금 레벨} 또는 {book: 각인}), prices는 거래소 최저가.
 * 보석은 같은 레벨 3개(11레벨은 2개)를 합성하므로 지금 보석을 뺀 나머지만 산다. 다음 레벨을 바로 사는 편이 싸면 그쪽을 쓴다.
 * 필요한 수량이나 시세를 모르면 추정하지 않고 null */
export interface Cost { gold: number; how: string }
export function stepCost(mat: Mat | undefined, prices: Prices | null): Cost | null {
  if (!mat || !prices) return null;
  if (mat.book) { const p = prices.books[mat.book]; return p ? { gold: p * 5, how: '각인서 5권' } : null; }
  const lv = mat.gem;
  if (lv == null) return null;
  const n = lv === 11 ? 1 : 2, ways: Cost[] = [];
  if (prices.gems[lv]) ways.push({ gold: prices.gems[lv] * n, how: `${lv}레벨 보석 ${n}개` });
  if (prices.gems[lv + 1]) ways.push({ gold: prices.gems[lv + 1], how: `${lv + 1}레벨 보석 1개` });
  return ways.sort((a, b) => a.gold - b.gold)[0] || null;
}

/* nextSteps를 골드 효율 순(전투력 1%당 골드)과 비용을 모르는 것으로 나눈다. 레벨이 같은 보석은 효과와 비용이 같아 하나로 묶는다 */
export type Priced<C extends Parsed = Parsed> = Step<C> & { same: number } & Partial<Cost> & { perPct?: number };
export function recommend<C extends Parsed>(steps: Step<C>[], prices: Prices | null): { priced: Priced<C>[]; unpriced: Priced<C>[] } {
  const priced: Priced<C>[] = [], unpriced: Priced<C>[] = [], gems: Record<number, Priced<C>> = {};
  for (const s of steps) {
    const lv = s.mat && s.mat.gem;
    if (lv && gems[lv]) { gems[lv].same++; continue; }
    const cost = stepCost(s.mat, prices), x: Priced<C> = { ...s, same: 1, ...(cost && { ...cost, perPct: cost.gold / s.pct }) };
    if (lv) gems[lv] = x;
    (cost ? priced : unpriced).push(x);
  }
  return { priced: priced.sort((a, b) => a.perPct! - b.perPct!), unpriced };
}
