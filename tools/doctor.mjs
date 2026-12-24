// 실제 API 응답을 파서가 제대로 읽는지 점검한다. 사용: npm run doctor -- 캐릭터이름
import { LostArk } from '../src/lib/lostark.ts';
import { parse, problems } from '../src/lib/parser.ts';

const name = process.argv[2], token = (process.env.LOSTARK_JWT || '').trim().replace(/^bearer /, '').trim();
const fail = (code, message) => { console.log(message); process.exit(code); };
if (!name) fail(2, '사용: npm run doctor -- 캐릭터이름');
if (!token) fail(2, 'LOSTARK_JWT가 비어 있습니다. .env를 확인해 주세요.');
const raw = await new LostArk(token).character(name).catch(e => fail(1, `조회 실패(${e.status}): ${e.message}`));
const c = parse(raw), bad = problems(c), n = x => x.toLocaleString('ko-KR');
console.log(`${c.name} · ${c.cls} · Lv.${c.itemLevel} · 전투력 ${n(c.combatPower)} · 기본 공격력 ${n(c.baseAttack)}`);
for (const g of c.gear) {
  const inf = g.infusion && ` 위상 ${g.infusion.phase} [${g.infusion.lines.map(l => `${l.k} ${l.v}${l.pct ? '%' : ''} ${l.rank ?? '등급 모름'}`).join(' / ')}]`;
  console.log(`  ${g.slot} Lv.${g.itemLevel} 재련 ${g.refine ?? '-'} 증폭 ${g.amp} 연마 ${g.honing}${inf ?? ''}`);
}
console.log('  각인  ', c.engravings.map(e => `${e.name} 각인서${e.books} 슬롯${e.slot}`).join(', '));
console.log('  보석  ', c.gems.map(g => g.kind + g.level).join(', '));
console.log('  그리드', c.grid.effects, c.grid.cores.map(k => `${k.name} ${k.point}P`).join(', '));
console.log(bad.length ? bad.map(b => '  ! ' + b).join('\n') : '  모든 항목을 읽었습니다.');
process.exitCode = bad.length ? 1 : 0;
