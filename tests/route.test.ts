import { expect, test } from 'vitest';
import { hrefOf, parsePath } from '@/lib/route.ts';

test('공유 주소는 만들고 읽어도 같은 캐릭터를 가리킨다', () => {
  expect(parsePath(hrefOf('compare', '가나', '다라'))).toEqual({ view: 'compare', names: ['가나', '다라'] });
  expect(parsePath(hrefOf('simulate', '가나', '다라'))).toEqual({ view: 'simulate', names: ['가나'] });
  expect(parsePath('/lookup/가나')).toEqual({ view: 'lookup', names: ['가나'] });
  expect(parsePath('/')).toEqual({ view: 'simulate', names: [] });
});

test.each(['/없는화면', '/constructor', '/lookup/가나/다라', '/compare/가나/다라/마바', '/lookup/<b>', '/lookup/%E0%A4%A', '/favicon.ico'])('%s는 없는 주소다', p => {
  expect(parsePath(p)).toBeNull();
});
