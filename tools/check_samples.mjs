// 배포되는 엔진(src/lib/engine.ts)을 실측 표본에 그대로 적용해 본다. 실행: node tools/check_samples.mjs
import fs from 'node:fs';
import * as E from '../src/lib/engine.ts';

const [head, ...body] = fs.readFileSync(new URL('../tests/samples.csv', import.meta.url), 'utf8').trim().split('\n').map(l => l.split(','));
const G = { 고: '고대', 유: '유물', 전: '전설', 영: '영웅' }, NAME = { 무기: '무기' };
const rows = body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]]))).map(r => {
  const cores = [...r.core.matchAll(/(질해|질달|질별|혼해|혼달|혼별)([가-힣]{0,2}?)(고|유|전|영)(\d+)/g)].map(m => ({ name: NAME[m[2]] || m[2], grade: G[m[3]], point: +m[4] }));
  const [atk, add, , , ] = r.fx.split('.').map(Number), boss = +r.fx.split('.')[2];
  const L = (k, v, pct = true) => ({ k, v: +v, pct });
  const c = { combatPower: +r.cp, avatarPct: +r.av, stats: {}, grid: { cores, effects: { '공격력': atk, '추가 피해': add, '보스 피해': boss } },
    gems: [...r.gem].map(x => ({ level: parseInt(x, 16) })), engravings: [...r.eng.matchAll(/(\d)(\d)/g)].map(m => ({ slot: +m[1], books: +m[2] })),
    gear: [{ slot: '무기', grade: +r.es ? '에스더' : '고대', weaponAtk: +r.w + (+r.es ? 18770 : 0), mainStat: +r.m, amp: +r.amp, hone_lines: [L('기본 공격력', r.bf, false), L('무기 공격력', r.wp)],
      infusion: { phase: 1, base: +r.bp, lines: [L('스킬 위력', r.sp), L('스킬 피해', r.sd)] } }] };
  const g = E.groups(c);
  return { cp: +r.cp, ba: +r.ba, c, support: cores.some(k => k.name === '낙인'), full: c.gems.length === 11, baseErr: (E.baseAttack(g) / +r.ba - 1) * 100, k: Math.log(+r.cp) - E.lnIndex(g) + E.terms(g).base - Math.log(+r.ba) };
});
const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const main = rows.filter(r => !r.support && r.full && r.cp >= E.MIN_CP && Math.abs(r.baseErr) < 10), C = med(main.map(r => r.k));
for (const r of main) r.err = (Math.exp(C - r.k) - 1) * 100;
const q = (a, p) => [...a].map(Math.abs).sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
const stat = f => ({ median: q(main.map(f), .5), p90: q(main.map(f), .9), max: q(main.map(f), 1) });
export { C };
export const n = main.length, cp = stat(r => r.err), base = stat(r => r.baseErr);
if (import.meta.main ?? process.argv[1]?.endsWith('check_samples.mjs')) console.log({ C, n, cp, base });
