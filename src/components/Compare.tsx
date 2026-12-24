import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as E from '@/lib/engine.ts';
import { josa, n0, n2, slotName } from '@/lib/format.ts';
import type { Character, Gear } from '@/lib/types.ts';
import { Scale, type Weight } from './charts.tsx';
import { LineText } from './ui.tsx';

type Pair = { a: Character; b: Character };
type Field = 'level' | 'step';

function weights({ a, b }: Pair): Weight[] {
  const x = E.explain(a, b);
  return [...x.parts, { key: 'hidden', label: '식 밖의 차이', ln: x.hidden.ln }];
}

export function CompareHero({ a, b }: Pair) {
  const [hi, lo] = b.combatPower >= a.combatPower ? [b, a] : [a, b];
  return (
    <div className="hero">
      <div>
        <div className="pair">{[a, b].map((c, i) => <div key={i}><h2>{c.name}</h2><p>{c.cls}<br />Lv.{n2(c.itemLevel)}</p><div className="big">{n0(c.combatPower)}</div></div>)}</div>
        <p className="gain">{a.name === b.name ? '같은 캐릭터입니다' : `${hi.name}${josa(hi.name)} ${(hi.combatPower / lo.combatPower).toFixed(2)}배`}</p>
      </div>
      <Scale labels={[a.name, b.name]} from={a.combatPower} to={b.combatPower} parts={weights({ a, b })} />
    </div>
  );
}

const sum = <X,>(xs: X[], f: (x: X) => number) => xs.reduce((n, x) => n + f(x), 0);
const TOTALS: [string, (c: Character) => number | string][] = [
  ['보석 평균 레벨', c => (c.gems.length ? sum(c.gems, g => g.level) / c.gems.length : 0).toFixed(1)],
  ['각인서 합계', c => sum(c.engravings, e => e.books)], ['각인 슬롯 합계', c => sum(c.engravings, e => e.slot)], ['코어 포인트 합계', c => sum(c.grid.cores, k => k.point)],
  ...Object.keys(E.T.grid).map((k): [string, (c: Character) => number] => [`${k} (아크 그리드)`, c => c.grid.effects[k] || 0]),
];

const stepOf = (g?: Gear) => g?.refine ?? g?.infusion?.phase ?? 0;
const stepText = (g?: Gear) => !g ? '' : g.refine != null ? `재련 ${g.refine}` : g.infusion ? `위상 ${g.infusion.phase}` : '';
const differs = (p: Gear | undefined, q: Gear | undefined, f: Field) =>
  f === 'level' && p?.itemLevel !== q?.itemLevel || JSON.stringify(E.effects(p)[f]) !== JSON.stringify(E.effects(q)[f]);

type TipAt = { slot: string; field: Field; cell: HTMLElement };

/* 표가 가로 스크롤 상자 안이라 잘리지 않게 body에 띄운다 */
function Tip({ a, b, at: { slot, field, cell } }: Pair & { at: TipAt }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const tip = box.current!, r = cell.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, below = r.bottom + 6;
      tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, document.documentElement.clientWidth - w - 8)) + 'px';
      tip.style.top = (below + h > innerHeight - 8 && r.top - h - 6 >= 8 ? r.top - h - 6 : below) + 'px';
    };
    place();
    addEventListener('scroll', place, true); addEventListener('resize', place);
    return () => { removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  }, [cell]);
  return createPortal(
    <div id="tip" role="tooltip" ref={box}><b>{slotName(slot)}</b><div>{[a, b].map((c, i) => {
      const g = c.gear.find(g => g.slot === slot), secs = E.effects(g)[field], head = g && field === 'level';
      return <section key={i}><strong>{c.name}</strong>
        {head && <p>{g.grade} Lv.{g.itemLevel}</p>}
        {secs.map(s => { const refine = s.title.startsWith('재련'), cls = refine ? 'step' : undefined; return <Fragment key={s.title}>
          <small className={refine || s.title.startsWith('연마') ? 'step' : undefined}>{s.title}</small>{s.lines.length ? s.lines.map((l, j) => <p key={j} className={cls}><LineText l={l} /></p>) : <p>없음</p>}
        </Fragment>; })}
        {!secs.length && !head && <p>없음</p>}
      </section>;
    })}</div></div>, document.body);
}

export function CompareMain({ a, b }: Pair) {
  const [tip, setTip] = useState<TipAt | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setTip(null); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);
  const all = weights({ a, b }), mx = Math.max(...all.map(p => Math.abs(p.ln)), .01);

  const cell = (slot: string, mine: Gear | undefined, other: Gear | undefined, field: Field) => {
    const level = field === 'level', d = differs(mine, other, field), win = level ? !!mine && !!other && mine.itemLevel > other.itemLevel : stepOf(mine) > stepOf(other);
    const text = level ? mine ? mine.itemLevel : '–' : stepText(mine) || (d ? '–' : '');
    const show = (e: { currentTarget: HTMLElement }) => setTip({ slot, field, cell: e.currentTarget }), hide = () => setTip(null);
    return <td className={[win && 'w', d && 'd'].filter(Boolean).join(' ') || undefined}
      {...(d && { tabIndex: 0, 'aria-describedby': 'tip', onPointerEnter: show, onFocus: show, onPointerLeave: hide, onBlur: hide })}>
      <span>{text}</span></td>;
  };

  return <>
    {(a.role === 'support' || b.role === 'support') && <p className="note">서포터는 전투력 산정 방식이 달라 요인별 몫이 맞지 않습니다. 장비 대조만 참고하세요.</p>}
    <div className="cols">
      <section>
        <h3>어디서 차이가 나는가</h3>
        <p className="note">왼쪽은 {a.name}, 오른쪽은 {b.name}의 우위입니다. 다른 조건이 같을 때 그 요소 하나가 만드는 전투력 차이라서, 모두 곱하면 전체 차이가 됩니다.</p>
        <ul className="bars">{all.map(p => { const w = Math.abs(p.ln) / mx * 50; return <li key={p.key} className={p.key === 'hidden' ? 'h' : undefined}>
          <span>{p.label}</span><span className="t"><i className={p.ln > 0 ? 'b' : undefined} style={{ left: `${p.ln > 0 ? 50 : 50 - w}%`, width: `${w}%` }} /></span><span className="n">{(Math.exp(Math.abs(p.ln)) * 100 - 100).toFixed(1)}%</span>
        </li>; })}</ul>
        <p className="note"><br />식 밖의 차이는 동료·카드 등 API로 볼 수 없는 값과 계산 오차입니다.</p>
      </section>
      <section>
        <h3>세팅 수치</h3>
        <table><tbody>{TOTALS.map(([label, f]) => { const p = f(a), q = f(b); return <tr key={label}>
          <td className={+p > +q ? 'w' : undefined}>{p}</td><td></td><td>{label}</td><td className={+q > +p ? 'w' : undefined}>{q}</td>
        </tr>; })}</tbody></table>
      </section>
    </div>
    <h3>부위별 대조</h3>
    <p className="note">점선 밑줄이 있는 칸은 두 캐릭터의 효과가 다른 곳입니다. 마우스를 올리거나 누르면 효과가 나옵니다.</p>
    <div className="scroll"><table><tbody>
      <tr><th>{a.name}</th><th></th><th>부위</th><th></th><th>{b.name}</th></tr>
      {E.SLOTS.map(s => { const p = a.gear.find(g => g.slot === s), q = b.gear.find(g => g.slot === s); return <tr key={s}>
        {cell(s, p, q, 'step')}{cell(s, p, q, 'level')}<td>{slotName(s)}</td>{cell(s, q, p, 'level')}{cell(s, q, p, 'step')}
      </tr>; })}
    </tbody></table></div>
    {tip && <Tip a={a} b={b} at={tip} />}
  </>;
}
