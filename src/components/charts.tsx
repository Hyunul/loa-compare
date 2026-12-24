import * as E from '@/lib/engine.ts';
import type { Character, Parsed } from '@/lib/types.ts';

export type Weight = { key: E.GroupKey | 'hidden'; label: string; ln: number };
const COLOR: Record<Weight['key'], string> = { gear: '#8fd3cf', refine: '#ffb38a', infusion: '#d9c2ff', gems: '#ffe08a', engraving: '#a9d18e', grid: '#8fb8ff', esther: '#8ff0e4', hidden: '#5f8d90' };

function Pan({ x, y, label, parts, k }: { x: number; y: number; label: string; parts: Weight[]; k: number }) {
  let top = 176;
  return (
    <g className="pan" transform={`translate(0 ${y})`}>
      <path d={`M${x} 44 L${x - 60} 176 M${x} 44 L${x + 60} 176`} stroke="#b9dcdc" strokeWidth="1.5" fill="none" />
      {parts.map(p => {
        const h = Math.max(3, Math.abs(p.ln) * k); top -= h;
        return <g key={p.key}>
          <rect x={x - 50} y={top} width="100" height={h - 1} rx="2" fill={COLOR[p.key]} />
          {h > 16 && <text x={x} y={top + h / 2 + 4.5} textAnchor="middle" fontSize="13" fill="#062b2e">{p.label}</text>}
        </g>;
      })}
      <path d={`M${x - 68} 176 h136 q-10 20 -40 20 h-56 q-30 0 -40 -20z`} fill="#e3c7a1" />
      <path d={`M${x - 68} 176 h136 l-3 5 h-130z`} fill="#fff3df" />
      <text x={x} y="216" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">{label}</text>
    </g>
  );
}

/** 두 전투력의 차이를 기울기로, 요소별 몫을 접시 위의 추로 보여 주는 저울 */
export function Scale({ labels: [la, lb], from, to, parts }: { labels: [string, string]; from: number; to: number; parts: Weight[] }) {
  const ln = Math.log(to / from), th = Math.max(-11, Math.min(11, ln * (Math.abs(ln) < .15 ? 70 : 12) + Math.sign(ln) * .8));
  const left = parts.filter(p => p.ln < -1e-5), right = parts.filter(p => p.ln > 1e-5);
  const total = (s: Weight[]) => s.reduce((x, p) => x + Math.abs(p.ln), 0), k = Math.min(104 / Math.max(total(left), total(right), 1e-6), 1400);
  const dy = 140 * Math.sin(th * Math.PI / 180);
  return (
    <svg viewBox="0 0 440 268" role="img" aria-label={`${la}와 ${lb}의 전투력 저울`}>
      <path d="M214 44h12l5 190h-22z" fill="#cda873" /><path d="M220 44h6l5 190h-11z" fill="#a98352" /><path d="M150 252q4-20 40-20h60q36 0 40 20z" fill="#e3c7a1" />
      <Pan x={80} y={-dy} label={la} parts={left} k={k} /><Pan x={360} y={dy} label={lb} parts={right} k={k} />
      <g id="beam" transform={`rotate(${th} 220 44)`}><path d="M74 41 Q220 24 366 41 L366 47 Q220 40 74 47z" fill="#fff3df" /><path d="M74 44 Q220 34 366 44 L366 47 Q220 40 74 47z" fill="#cda873" /></g>
      <circle cx="220" cy="38" r="9" fill="#ff8a4d" />
    </svg>
  );
}

/** 이 캐릭터의 전투력에서 각 요소가 얹은 몫 */
export function Breakdown({ c }: { c: Character }) {
  const t = E.terms(E.groups(c)), K = E.COEF, base = E.baseAttack(E.groups(c));
  const without = (f: Partial<Parsed>) => Math.log(base / E.baseAttack(E.groups({ ...c, ...f })));
  const rows = ([
    ['refine', '재련', without({ gear: c.gear.map(g => ({ ...g, amp: 0 })) })],
    ['infusion', '마력 주입', without({ gear: c.gear.map(g => ({ ...g, infusion: null })) }) + K.sp[0] * t.sp + K.sd[0] * t.sd],
    ['gems', '보석', without({ gems: [] }) + K.gem[0] * t.gem],
    ['grid', '아크 그리드', without({ grid: { ...c.grid, cores: [] } }) + t.atk + t.dmg + t.core],
    ['engraving', '각인 단계', t.eng],
    ...(t.esther ? [['esther', '에스더 무기', K.esther[0]]] : []),
  ] as [E.GroupKey, string, number][]).map(([key, label, v]) => ({ key, label, pct: Math.exp(v) * 100 - 100 })).sort((a, b) => b.pct - a.pct);
  const mx = Math.max(...rows.map(r => r.pct), 1);
  return (
    <svg viewBox={`0 0 440 ${rows.length * 44 + 26}`} role="img" aria-label="성장 요소별 전투력 증가 효과">
      <text x="0" y="14" fontSize="14" fill="#b9dcdc">요소별로 얹은 전투력 (추정)</text>
      {rows.map((r, i) => { const w = 270 * r.pct / mx, y = i * 44; return <g key={r.key}>
        <text x="0" y={y + 48} fontSize="15" fill="#fff">{r.label}</text>
        <rect x="92" y={y + 30} width={w} height="26" rx="3" fill={COLOR[r.key]} />
        <text x={98 + w} y={y + 49} fontSize="15" fontWeight="700" fill="#fff">+{r.pct.toFixed(0)}%</text>
      </g>; })}
    </svg>
  );
}
