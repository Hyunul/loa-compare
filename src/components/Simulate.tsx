import { useEffect, useMemo } from 'react';
import * as E from '@/lib/engine.ts';
import { lineValueText, man, n0, signed, signed0, slotName, who } from '@/lib/format.ts';
import type { Character, Gear, Line } from '@/lib/types.ts';
import { Scale } from './charts.tsx';
import { LineList, Warnings } from './ui.tsx';
import type { PriceState } from './usePrices.ts';

export function SimulateHero({ base, cur }: { base: Character; cur: Character }) {
  if (base.role === 'support') return <div className="hero"><div><h2>{base.name}</h2><p>{who(base)}</p></div></div>;
  const p = E.predict(base, cur), changed = cur !== base;
  return (
    <div className="hero">
      <div>
        <h2>{base.name}</h2><p>{who(base)}</p><div className="big">{n0(p.cp)}</div>
        <p className="gain">{changed ? `${signed0(p.gain)} (${signed(p.pct, 2)}%)` : '아래에서 단계를 바꿔 보세요'}</p>
        {changed && <p>90% 범위 {n0(p.lo)} ~ {n0(p.hi)}</p>}
      </div>
      <Scale labels={['지금 ' + n0(base.combatPower), '예상 ' + n0(p.cp)]} from={base.combatPower} to={p.cp} parts={E.explain(base, { ...cur, combatPower: p.cp }).parts} />
    </div>
  );
}

function Stepper({ label, value, was, onStep }: { label: string; value: number; was: number; onStep: (d: 1 | -1) => void }) {
  return (
    <span className="st">
      <button type="button" aria-label={`${label} 내리기`} onClick={() => onStep(-1)}>−</button>
      <output className={value !== was ? 'ch' : label === '재련' ? 'step' : undefined}><small>{label}</small>{value}</output>
      <button type="button" aria-label={`${label} 올리기`} onClick={() => onStep(1)}>+</button>
    </span>
  );
}

const NONE: Line = { k: '없음', v: 0, pct: true };
const isKnown = (k: string) => E.LINE_KINDS.includes(k);

/* 등급마다 수치가 고정이라 고르기만 한다. 표에 없는 수치면 '현재 값'으로 남겨 둔다 */
function LineEditor({ g, l, i, onChange }: { g: Gear; l: Line; i: number; onChange: (k: string, rank: string) => void }) {
  const phase = g.infusion?.phase || 1, known = isKnown(l.k), hit = known && E.lineValue(g.slot, phase, l.k, l.rank) === l.v;
  const rank = known && !hit ? '' : l.rank ?? '';
  return (
    <div className="ln">
      <select aria-label={`${i + 1}번째 효과`} value={known ? l.k : NONE.k} onChange={e => onChange(e.target.value, rank || '최하급')}>
        {[...E.LINE_KINDS, NONE.k].map(k => <option key={k}>{k}</option>)}
      </select>
      <select aria-label={`${i + 1}번째 등급`} value={rank} disabled={!known} className={hit ? `r${l.rank}` : undefined} onChange={e => onChange(l.k, e.target.value || '최하급')}>
        {!known && <option value={rank}>–</option>}
        {known && !hit && <option value="">현재 값 {lineValueText(l)}</option>}
        {known && E.RANKS.map(r => <option key={r} className={`r${r}`} value={r}>{r} {lineValueText({ v: E.lineValue(g.slot, phase, l.k, r)!, pct: l.pct })}</option>)}
      </select>
    </div>
  );
}

type Edit = (f: (c: Character) => Character) => void;

function GearRow({ g, was, edit, open, onToggle }: { g: Gear; was: Gear; edit: Edit; open: boolean; onToggle: (open: boolean) => void }) {
  const infusable = E.INFUSE_SLOTS.includes(g.slot), lines = [0, 1, 2].map(i => g.infusion?.lines[i] ?? NONE), phase = g.infusion?.phase || 0;
  const shown = lines.filter(l => isKnown(l.k));
  return (
    <div className="ctl">
      <b className={`g${g.grade}`}>{slotName(g.slot)}</b>
      <Stepper label="레벨" value={g.itemLevel} was={was.itemLevel} onStep={d => edit(c => E.edit.itemLevel(c, g.slot, g.itemLevel + d * 5))} />
      {g.refine != null && <Stepper label="재련" value={g.refine} was={was.refine ?? 0} onStep={d => edit(c => E.edit.refine(c, g.slot, g.refine! + d))} />}
      {infusable && <Stepper label="위상" value={phase} was={was.infusion?.phase || 0} onStep={d => edit(c => E.edit.phase(c, g.slot, phase + d))} />}
      {infusable && <details open={open} onToggle={e => onToggle(e.currentTarget.open)}>
        <summary>마력 효과 {shown.length ? <LineList lines={shown} /> : '없음'}</summary>
        {lines.map((l, i) => <LineEditor key={i} g={g} l={l} i={i} onChange={(k, rank) => edit(c => E.edit.line(c, g.slot, i, k, rank))} />)}
        <p className="note">등급별 수치는 위상 단계마다 정해져 있습니다. 위상을 바꾸면 수치도 그 단계에 맞춰 바뀝니다.</p>
      </details>}
    </div>
  );
}

const PRESETS: [string, (c: Character) => Character][] = [
  ['재련 모두 25', c => c.gear.reduce((n, g) => g.refine != null && g.refine < 25 ? E.edit.refine(n, g.slot, 25) : n, c)],
  ['위상 모두 11', c => E.INFUSE_SLOTS.reduce((n, s) => (c.gear.find(g => g.slot === s)?.infusion?.phase || 0) < 11 ? E.edit.phase(n, s, 11) : n, c)],
  ['보석 모두 12', c => c.gems.reduce((n, g, i) => g.level < 12 ? E.edit.gem(n, i, 12) : n, c)],
  ['각인 슬롯 모두 7', c => c.engravings.reduce((n, e, i) => e.slot < 7 ? E.edit.engraving(n, i, 'slot', 7) : n, c)],
];

/** 추천 스펙업. 시세가 없으면 효과 큰 순으로만 보여 준다 */
function NextSteps({ cur, prices, message, onPick }: { cur: Character; onPick: (c: Character) => void } & Pick<PriceState, 'prices' | 'message'>) {
  const { priced, unpriced } = useMemo(() => E.recommend(E.nextSteps(cur), prices), [cur, prices]);
  const best = priced.slice(0, 10), rest = unpriced.slice(0, prices ? 8 : 12);
  const list = (steps: E.Priced<Character>[]) => <ul className="next">{steps.map((s, i) => <li key={i}><button type="button" onClick={() => onPick(s.state)}>
    <span>{slotName(s.label)}{s.same > 1 && ` 외 ${s.same - 1}개`}</span><em>+{s.pct.toFixed(2)}%</em>
    <small>{s.detail}{s.gold && ` · ${s.how}`}</small><small>+{n0(s.gain)}</small>
    {s.gold && <><strong>{n0(s.gold)} 골드</strong><small>1%당 {man(s.perPct!)} 골드</small></>}
  </button></li>)}</ul>;
  return (
    <section>
      {prices && <>
        <h3>추천 스펙업, 골드 효율 순</h3>
        <p className="note">전투력 1%를 올리는 데 드는 골드가 적은 순서입니다. {new Date(prices.at * 1000).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })} 거래소 최저가로 계산해, 여러 개를 사면 더 들 수 있습니다. 레벨이 같은 보석은 하나로 묶었고 금액은 1개를 올리는 값입니다. 가지고 있는 재료와 귀속 보석은 반영하지 않았습니다. 누르면 적용됩니다.</p>
        {best.length ? list(best) : <p className="note">시세로 계산할 수 있는 보석·각인서 단계가 남아 있지 않습니다.</p>}
      </>}
      {(!prices || rest.length > 0) && <>
        <h3>{prices ? '골드를 계산할 수 없는 수단' : '다음 한 단계'}, 효과 큰 순</h3>
        <p className="note">{prices ? '필요한 재료 수량이나 시세를 확인하지 못해 금액을 표시하지 않았습니다.' : `한 단계만 올렸을 때의 예상 증가량입니다. ${message} 누르면 적용됩니다.`}</p>
        {list(rest)}
      </>}
    </section>
  );
}

interface Props {
  base: Character; cur: Character; canUndo: boolean; edit: Edit; onUndo: () => void; onReset: () => void;
  open: ReadonlySet<string>; onToggle: (slot: string, open: boolean) => void; market: PriceState;
}

export function SimulateMain({ base, cur, canUndo, edit, onUndo, onReset, open, onToggle, market }: Props) {
  const support = base.role === 'support';
  useEffect(() => { if (!support) market.refresh(); });   // 오래된 시세만 다시 받는다
  if (support) return <p className="note">서포터 전투력은 산정 방식이 달라 아직 시뮬레이션을 지원하지 않습니다. 조회와 대조는 쓸 수 있습니다.</p>;
  const p = E.predict(base, cur), changed = cur !== base;
  return <>
    <Warnings c={base} />
    <div className="stick">
      <span>예상 전투력</span><strong>{n0(p.cp)}</strong><span className={p.gain < 0 ? 'dn' : 'up'}>{changed ? signed(p.pct, 2) + '%' : '변경 없음'}</span>
      <span><button type="button" disabled={!canUndo} onClick={onUndo}>되돌리기</button><button type="button" disabled={!changed} onClick={onReset}>처음으로</button></span>
    </div>
    <div className="cols">
      <section>
        <h3>장비 · 재련 · 마력 주입</h3>
        <div className="pre">{PRESETS.map(([label, f]) => <button type="button" key={label} onClick={() => edit(f)}>{label}</button>)}</div>
        {cur.gear.map((g, i) => <GearRow key={g.slot} g={g} was={base.gear[i]} edit={edit} open={open.has(g.slot)} onToggle={v => onToggle(g.slot, v)} />)}
        <h3>각인</h3>
        {cur.engravings.map((e, i) => <div className="ctl" key={i}><b className="wide">{e.name}</b>
          <Stepper label="각인서" value={e.books} was={base.engravings[i].books} onStep={d => edit(c => E.edit.engraving(c, i, 'books', e.books + d))} />
          <Stepper label="슬롯" value={e.slot} was={base.engravings[i].slot} onStep={d => edit(c => E.edit.engraving(c, i, 'slot', e.slot + d))} /></div>)}
        <h3>보석</h3>
        {cur.gems.map((g, i) => <div className="ctl" key={i}><b className="wide">{g.skill} ({g.kind})</b>
          <Stepper label="레벨" value={g.level} was={base.gems[i].level} onStep={d => edit(c => E.edit.gem(c, i, g.level + d))} /></div>)}
        <h3>아크 그리드</h3>
        {cur.grid.cores.map((k, i) => <div className="ctl" key={i}><b className={`wide g${k.grade}`}>{k.name}</b>
          <Stepper label="포인트" value={k.point} was={base.grid.cores[i].point} onStep={d => edit(c => E.edit.core(c, i, k.point + d))} /></div>)}
        {Object.keys(E.T.grid).map(k => { const lv = cur.grid.effects[k] || 0; return <div className="ctl" key={k}><b className="wide">젬 {k}</b>
          <Stepper label="레벨" value={lv} was={base.grid.effects[k] || 0} onStep={d => edit(c => E.edit.gridLevel(c, k, lv + d))} /></div>; })}
      </section>
      <NextSteps cur={cur} prices={market.prices} message={market.message} onPick={c => edit(() => c)} />
    </div>
  </>;
}
