import { Fragment } from 'react';
import * as E from '@/lib/engine.ts';
import { lineValueText, n0 } from '@/lib/format.ts';
import type { Character, Line } from '@/lib/types.ts';

/** 효과 한 줄. 마력 주입·연마 옵션은 등급의 색과 이름을 붙인다 */
export function LineText({ l }: { l: Line }) {
  const text = `${l.k} +${lineValueText(l)}`;
  return l.rank ? <span className={`r${l.rank}`}>{text} ({l.rank})</span> : text;
}

/** 여러 줄을 " / "로 잇는다 */
export const LineList = ({ lines }: { lines: Line[] }) => lines.map((l, i) => <Fragment key={i}>{i > 0 && ' / '}<LineText l={l} /></Fragment>);

/** 결과를 믿기 어려운 캐릭터라는 안내 */
export function Warnings({ c }: { c: Character }) {
  return <>
    {c.combatPower < E.MIN_CP && <p className="note">전투력 {n0(E.MIN_CP)} 미만은 검증한 표본이 없어 예상이 크게 빗나갈 수 있습니다.</p>}
    {c.problems.length > 0 && <p className="note">{c.problems.join(' ')} 이 캐릭터는 결과가 부정확할 수 있습니다.</p>}
  </>;
}
