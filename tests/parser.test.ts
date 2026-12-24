import { expect, test } from 'vitest';
import { parse, parseGear, problems, type Raw } from '@/lib/parser.ts';
import raws from '../data/demo_raw.json';
import parsed from './fixtures/demo-parsed.json';
import cases from './fixtures/parser-cases.json';

const read = (raw: Raw) => { const c = parse(raw); return { ...c, problems: problems(c) }; };

// 기준 파일은 Next.js로 옮기기 전 Python 파서가 만든 출력이다. 연마 등급(rank)만 나중에 더했다
test('예시 캐릭터를 빠짐없이, Python 파서와 똑같이 읽는다', () => {
  raws.forEach((raw, i) => {
    const c = read(raw);
    expect(c).toEqual(parsed[i]);
    expect(c.problems).toEqual([]);
    expect(new Set(c.gear.map(g => g.slot)).size).toBe(16);
  });
});

test('빠지거나 깨진 필드, 실제 응답의 색·줄바꿈 표기도 똑같이 읽는다', () => {
  for (const c of cases) expect(read(c.raw)).toEqual(c.parsed);
});

test('마력 주입 등급은 수치의 글자색에서 온다', () => {
  const inf = read(cases[2].raw).gear[0].infusion!;
  expect([inf.phase, inf.base]).toEqual([5, .93]);
  expect(inf.lines.map(l => l.rank)).toEqual(['최상급', '상급', '중급', '하급', '최하급', null]);
});

// 실제 응답의 연마 줄은 색 앞에 #이 없다: <FONT COLOR='ce43fc'>+400</FONT>
test('연마 등급도 수치의 글자색에서 온다', () => {
  const line = (k: string, v: string, color: string) => `${k} <FONT COLOR='${color}'>${v}</FONT>`;
  const Tooltip = JSON.stringify({ a: '아이템 레벨 1825 (티어 4)', b: { t: "<FONT COLOR='#d4ff88'>[연마]</font> <FONT COLOR='#FFD200'>5단계</font>",
    v: [line('기본 공격력', '+200', '91fe02'), line('힘 / 민첩 / 지능', '+2340', '00b5ff'), line('기본 공격력', '+400', 'ce43fc'), line('무기 공격력', '+0.40%', 'fe9600'), '극대화 +6'].join('<br>') } });
  const g = parseGear({ Type: '투구', Tooltip })!;
  expect(g.honing).toBe(5);
  expect(g.hone_lines.map(l => [l.v, l.rank])).toEqual([[200, '하급'], [2340, '중급'], [400, '상급'], [.4, '최상급'], [6, undefined]]);
});

test('빈 응답은 예외가 아니라 문제 목록으로 알린다', () => {
  expect(read({}).problems.length).toBeGreaterThan(0);
});
