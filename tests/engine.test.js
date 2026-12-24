import assert from 'node:assert';
import { test } from 'vitest';
import * as E from '@/lib/engine.ts';
import cs from './fixtures/demo-parsed.json';
import fit from './fixtures/fit.json';
import { cp, base, n } from '../tools/check_samples.mjs';

const near = (a, b, e) => assert(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test('배포 엔진을 2부 실측 표본에 적용한 오차', () => {
  assert(n >= 30 && cp.median < 1.5 && cp.max < 4.5 && base.median < 1);
});

test('엔진의 계수가 2부 표본 회귀(tools/fit.py) 결과와 같다', () => {
  near(E.COEF.sp[0], fit.coef.sp, .01); near(E.COEF.gem[0], fit.coef.gem, .01); near(E.COEF.esther[0], fit.coef.esther, .002);
  assert(fit.max < 4);
});

test('수치표, 편집, 분해, 추천', () => {
  // 전투정보실에서 읽은 값과 표가 일치
  [['무기', 25, 2679], ['무기', 17, 1449], ['완갑', 22, 2155], ['무기', 8, 601], ['투구', 21, 662], ['투구', 25, 892], ['상의', 14, 373], ['하의', 11, 283], ['장갑', 17, 483]].forEach(([s, l, v]) => near(E.ampAt(s, l), v, 2));
  [['인장', 11, 2.33], ['성물', 4, .70], ['반지1', 5, .31], ['반지1', 11, .78]].forEach(([s, l, v]) => near(E.phaseBase(s, l), v, .006));
  [['인장', 11, 3.75], ['성물', 5, 2.40], ['목걸이', 8, 1.02], ['목걸이', 10, 1.17]].forEach(([s, l, v]) => near(E.topLine(s, l), v, .01));
  [['인장', 11, 2.77], ['성물', 7, 2.10], ['목걸이', 9, .81], ['목걸이', 1, .37]].forEach(([s, l, v]) => near(E.highLine(s, l), v, .011));
  for (const c of cs) {
    near(E.predict(c, c).cp, c.combatPower, 1e-6);                                    // 안 바꾸면 그대로
    const steps = E.nextSteps(c); assert(steps.length > 5);
    for (const s of steps) { assert(s.gain > 0 && s.lo <= s.cp && s.cp <= s.hi); }
    const up = E.edit.refine(c, '투구', 25), back = E.edit.refine(up, '투구', c.gear.find(g => g.slot === '투구').refine);
    near(E.predict(c, back).cp, c.combatPower, c.combatPower * 1e-4);                 // 올렸다 내리면 원래대로
    assert.strictEqual(E.edit.refine(c, '투구', 26), c); assert.strictEqual(E.edit.gem(c, 0, 13), c);
    // 전투 특성은 2부 표본에서 영향이 확인되지 않아 계산에 넣지 않는다
    near(E.predict(c, { ...c, stats: { 치명: 0, 특화: 0, 신속: 0, 기량: 0 } }).gain, 0, 1e-9);  // 범위 밖은 무시
  }
  const x = E.explain(cs[0], cs[1]); near(x.parts.reduce((a, p) => a + p.ln, 0) + x.hidden.ln, x.total, 1e-9);
  near(E.explain(cs[1], cs[0]).parts[1].ln, -x.parts[1].ln, 1e-9);                    // A↔B 대칭
  // 부위별 대조 툴팁: 레벨 칸은 기본 효과·연마, 단계 칸은 재련 또는 마력 주입
  const fx = s => E.effects(cs[0].gear.find(g => g.slot === s));
  assert.deepStrictEqual(fx('무기').level.map(s => s.title), ['기본 효과', '연마 3단계']);
  assert.deepStrictEqual(fx('무기').step, [{ title: '재련 24단계', lines: [{ k: '공격 증폭력', v: 2499, pct: false }] }]);
  assert.strictEqual(fx('투구').level[0].lines[0].k, '힘·민첩·지능');
  assert.deepStrictEqual(fx('인장').step.map(s => [s.title, s.lines.length]), [['위상 9단계', 1], ['마력 주입 효과', 3]]);
  assert.deepStrictEqual(fx('허리띠').step, []);
  assert.deepStrictEqual(E.effects(undefined), { level: [], step: [] });
  // 마력 주입의 힘/민첩/지능은 장비의 힘·민첩·지능과 똑같이 더한다
  const MAIN = '힘 / 민첩 / 지능', inMain = E.edit.line(cs[0], '팔찌', 0, MAIN, '최상급'), noLine = E.edit.line(cs[0], '팔찌', 0, '없음');
  const inGear = { ...noLine, gear: noLine.gear.map(g => g.slot === '투구' ? { ...g, mainStat: g.mainStat + E.lineValue('팔찌', 3, MAIN, '최상급') } : g) };
  assert.strictEqual(inMain.gear.find(g => g.slot === '팔찌').infusion.lines[0].pct, false);
  near(E.baseAttack(E.groups(inMain)), E.baseAttack(E.groups(inGear)), 1e-6);
  assert(E.predict(noLine, inMain).gain > 0);
  assert(E.explain(noLine, { ...inMain }).parts.find(p => p.key === 'infusion').ln > 0);   // 몫은 마력 주입에 잡힌다
  // 옵션 수치는 부위 종류·위상·종류·등급이 정한다. 아래는 모두 실제 응답에서 본 값
  [['목걸이', 5, '스킬 위력', '최상급', .8], ['목걸이', 8, '스킬 위력', '최상급', 1.02], ['인장', 10, '스킬 위력', '최상급', 3.52], ['인장', 11, '스킬 피해', '상급', 2.77],
    ['반지1', 6, '스킬 위력', '중급', .31], ['인장', 3, '스킬 위력', '중급', .72], ['성물', 11, '스킬 피해', '중급', 1], ['반지1', 3, '스킬 위력', '하급', .19], ['성물', 5, '스킬 피해', '하급', .51],
    ['귀걸이1', 5, '스킬 피해', '최하급', .12], ['성물', 7, '스킬 위력', '최하급', .62], ['성물', 2, '기본 공격력', '최상급', 3737], ['성물', 9, '기본 공격력', '상급', 3806], ['팔찌', 6, '기본 공격력', '하급', 402],
    ['성물', 1, '기본 공격력', '최하급', 520], ['성물', 3, MAIN, '최상급', 22100], ['팔찌', 4, MAIN, '최상급', 8221], ['성물', 3, MAIN, '상급', 11050], ['팔찌', 10, MAIN, '중급', 3313], ['성물', 2, MAIN, '하급', 3910], ['팔찌', 4, MAIN, '최하급', 1232]].forEach(([s, n, k, r, v]) => {
    assert.strictEqual(E.lineValue(s, n, k, r), v);
    const at1 = E.edit.line(E.edit.phase(cs[0], s, 1), s, 0, k, r), l = E.edit.phase(at1, s, n).gear.find(g => g.slot === s).infusion.lines[0];
    assert.deepStrictEqual([l.k, l.rank, l.v], [k, r, v]);                            // 위상을 바꾸면 그 단계의 고정 수치가 된다
  });
  for (const k of E.LINE_KINDS) for (const s of ['목걸이', '성물']) for (let n = 1; n < 12; n++) E.RANKS.reduce((p, r) => { const v = E.lineValue(s, n, k, r); assert(v > 0 && v < p); return v; }, Infinity);
  assert.strictEqual(E.lineValue('목걸이', 1, '최대 마나', '중급'), null);
  for (const c of cs) for (const g of c.gear) for (const l of g.infusion?.lines || []) { const v = E.lineValue(g.slot, g.infusion.phase, l.k, l.rank); assert(v === null || v === l.v, `${c.name} ${g.slot} ${l.k} ${l.v} ≠ ${v}`); }  // 예시 데이터도 실제 수치만 쓴다
  // 스펙업 비용: 보석은 지금 보석에 같은 레벨을 더해 합성하거나 다음 레벨을 산다. 각인서는 5권이 한 단계
  const P = { gems: { 8: 300, 9: 900, 10: 2500, 11: 7000, 12: 15000 }, books: { 원한: 100 } };
  assert.deepStrictEqual(E.stepCost({ gem: 8 }, P), { gold: 600, how: '8레벨 보석 2개' });
  assert.deepStrictEqual(E.stepCost({ gem: 11 }, P), { gold: 7000, how: '11레벨 보석 1개' });
  assert.deepStrictEqual(E.stepCost({ gem: 8 }, { gems: { 8: 300, 9: 500 }, books: {} }), { gold: 500, how: '9레벨 보석 1개' });
  assert.deepStrictEqual(E.stepCost({ gem: 8 }, { gems: { 9: 500 }, books: {} }), { gold: 500, how: '9레벨 보석 1개' });
  assert.deepStrictEqual(E.stepCost({ book: '원한' }, P), { gold: 500, how: '각인서 5권' });
  for (const [m, p] of [[{ gem: 5 }, P], [{ book: '없는각인' }, P], [undefined, P], [{ gem: 8 }, null]]) assert.strictEqual(E.stepCost(m, p), null);
  for (const c of cs) {
    const all = E.nextSteps(c), p = { gems: Object.fromEntries([...Array(12)].map((_, i) => [i + 1, 100 * 3 ** i])), books: Object.fromEntries(c.engravings.map(e => [e.name, 1e5])) };
    const { priced, unpriced } = E.recommend(all, p);
    assert.strictEqual([...priced, ...unpriced].reduce((n, s) => n + s.same, 0), all.length);     // 묶어도 빠지는 항목은 없다
    priced.forEach((s, i) => { assert(s.gold > 0 && (!i || priced[i - 1].perPct <= s.perPct)); near(s.perPct, s.gold / s.pct, 1e-6); });
    assert(unpriced.every(s => s.gold === undefined && !s.mat));                                  // 비용을 모르면 추정하지 않는다
    assert.strictEqual(E.recommend(all, null).priced.length, 0);
    const lv = priced.filter(s => s.mat.gem).map(s => s.mat.gem); assert.strictEqual(new Set(lv).size, lv.length);
  }
});
