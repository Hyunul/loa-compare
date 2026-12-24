import { useEffect, useState } from 'react';
import { n0, n2, slotName, who } from '@/lib/format.ts';
import type { Character, Sibling } from '@/lib/types.ts';
import { Breakdown } from './charts.tsx';
import { LineList, Warnings } from './ui.tsx';

export const LookupHero = ({ c }: { c: Character }) => (
  <div className="hero"><div><h2>{c.name}</h2><p>{who(c)}</p><div className="big">{n2(c.combatPower)}</div><p>전투력</p></div><Breakdown c={c} /></div>
);

function Siblings({ name, onPick }: { name: string; onPick: (name: string) => void }) {
  const [list, setList] = useState<Sibling[]>([]);
  useEffect(() => {
    const stop = new AbortController();
    fetch('/api/siblings/' + encodeURIComponent(name), { signal: stop.signal }).then(r => r.ok ? r.json() : []).then(setList)
      .catch(() => { /* 원정대 목록은 없어도 화면이 동작한다 */ });
    return () => stop.abort();
  }, [name]);
  return list.length > 0 && <div><h3>원정대</h3><div className="chips">{list.slice(0, 24).map(s =>
    <button type="button" key={s.server + s.name} onClick={() => onPick(s.name)}><b>{s.name}</b> {s.cls} {n0(s.itemLevel)}</button>)}</div></div>;
}

export function LookupMain({ c, onPick }: { c: Character; onPick: (name: string) => void }) {
  const facts = [['기본 공격력', n0(c.baseAttack)], ['공격력', n0(c.attack)], ...['치명', '특화', '신속', '기량'].map(k => [k, c.stats[k]])];
  return <>
    <Warnings c={c} />
    <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h3>장비 16부위</h3>
    <div className="gear">{c.gear.map((g, i) => <div className="item" key={i}>
      <b>{slotName(g.slot)}</b>
      <span><b className={`g${g.grade}`}>{g.grade}</b> Lv.{g.itemLevel}{g.refine != null && <> · <span className="step">재련 {g.refine}</span></>}{g.honing > 0 && ` · 연마 ${g.honing}`}{g.infusion && ` · 위상 ${g.infusion.phase}`}</span>
      {g.infusion && <small><LineList lines={g.infusion.lines} /></small>}
      {g.hone_lines.length > 0 && <small><LineList lines={g.hone_lines} /></small>}
    </div>)}</div>
    <h3>각인</h3>
    <ul className="chips">{c.engravings.map((e, i) => <li key={i}><b>{e.name}</b> 각인서 {e.books}단계{e.slot > 0 && ` · 슬롯 Lv.${e.slot}`}</li>)}</ul>
    <h3>보석</h3>
    <ul className="chips">{c.gems.map((g, i) => <li key={i}><b>{g.level}</b> {g.kind} · {g.skill}</li>)}</ul>
    <h3>아크 그리드</h3>
    <ul className="chips">
      {c.grid.cores.map((k, i) => <li key={i}><b className={`g${k.grade}`}>{k.name}</b> {k.point}P</li>)}
      {Object.entries(c.grid.effects).map(([k, v]) => <li key={k}>{k} Lv.{v}</li>)}
    </ul>
    <Siblings key={c.name} name={c.name} onPick={onPick} />
  </>;
}
