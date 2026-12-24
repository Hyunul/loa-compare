import { expect, test } from 'vitest';
import { parse, problems, type Raw } from '@/lib/parser.ts';
import raws from '../data/demo_raw.json';
import parsed from './fixtures/demo-parsed.json';
import cases from './fixtures/parser-cases.json';

const read = (raw: Raw) => { const c = parse(raw); return { ...c, problems: problems(c) }; };

// 기준 파일은 Next.js로 옮기기 전 Python 파서가 만든 출력이다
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

test('빈 응답은 예외가 아니라 문제 목록으로 알린다', () => {
  expect(read({}).problems.length).toBeGreaterThan(0);
});
