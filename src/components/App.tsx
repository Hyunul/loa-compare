'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { hrefOf, parsePath, titleOf, VIEWS, type View } from '@/lib/route.ts';
import type { Character } from '@/lib/types.ts';
import { CompareHero, CompareMain } from './Compare.tsx';
import { LookupHero, LookupMain } from './Lookup.tsx';
import { SimulateHero, SimulateMain } from './Simulate.tsx';
import { usePrices } from './usePrices.ts';

const TTL = 180_000, UNDO = 200;
const cache = new Map<string, { at: number; c: Promise<Character> }>();

async function request(name: string): Promise<Character> {
  let r: Response, j;
  try { r = await fetch('/api/character/' + encodeURIComponent(name)); j = await r.json(); } catch { throw Error('서버에 연결하지 못했습니다.'); }
  if (!r.ok) throw Error(j.detail || '조회하지 못했습니다.');
  return j;
}

async function load(input: string): Promise<Character> {
  const name = input.trim(), hit = cache.get(name);
  if (!name) throw Error('캐릭터 이름을 입력해 주세요.');
  if (hit && Date.now() - hit.at < TTL) return hit.c;
  const c = request(name);
  cache.set(name, { at: Date.now(), c });
  c.catch(() => cache.delete(name));
  return c;
}

/** a, b: 불러온 캐릭터. cur: 시뮬레이터에서 바꾼 a. hist: 되돌리기 기록 */
interface State { a: Character | null; b: Character | null; cur: Character | null; hist: Character[]; open: ReadonlySet<string> }
const EMPTY: State = { a: null, b: null, cur: null, hist: [], open: new Set() };

/* 새로 받은 캐릭터가 지금과 같으면(이름과 전투력) 바꿔 둔 값을 유지한다 */
const withA = (s: State, a: Character): State =>
  s.a && a.name === s.a.name && a.combatPower === s.a.combatPower ? s : { ...EMPTY, b: s.b, a, cur: a };

/* 화면은 모두 브라우저에서 그리므로, 서버를 다시 거치지 않고 주소만 바꾼다 */
const go = (href: string) => { if (href !== location.pathname) history.pushState(null, '', href); };

export default function App() {
  const path = usePathname(), route = useMemo(() => parsePath(path), [path]), view: View = route?.view ?? 'simulate';
  const [s, setS] = useState(EMPTY), [message, setMessage] = useState('');
  const [demo, setDemo] = useState<string[]>([]);
  const [qa, setQa] = useState(''), [qb, setQb] = useState('');
  const market = usePrices(), latest = useRef(s), seq = useRef(0);
  useEffect(() => { latest.current = s; }, [s]);

  /** 이름을 준 쪽만 불러온다. 그사이 다른 요청이 시작됐거나 실패하면 null */
  const fetchInto = useCallback(async (na?: string, nb?: string) => {
    const me = ++seq.current;
    setMessage('불러오는 중…');
    try {
      const [a, b] = await Promise.all([na === undefined ? null : load(na), nb === undefined ? null : load(nb)]);
      if (me !== seq.current) return null;
      setS(s => { const n = a ? withA(s, a) : s; return b ? { ...n, b } : n; });
      if (a) setQa(a.name);
      if (b) setQb(b.name);
      setMessage('');
      return { a, b };
    } catch (e) {
      if (me === seq.current) setMessage((e as Error).message);
      return null;
    }
  }, []);

  // 주소에 적힌 캐릭터가 지금 것과 다르면 불러온다 (공유 링크, 뒤로 가기)
  useEffect(() => {
    if (!route) return;
    document.title = titleOf(route);
    const [na, nb] = route.names, { a, b } = latest.current;
    const wantA = na !== a?.name ? na : undefined, wantB = nb !== b?.name ? nb : undefined;
    if (wantA || wantB) fetchInto(wantA, wantB);
  }, [route, fetchInto]);

  // 예시 모드면 비어 있는 자리를 예시 캐릭터로 채운다
  useEffect(() => {
    fetch('/api/status').then(r => r.json()).then(({ names }: { names: string[] }) => {
      if (!names.length) return;
      setDemo(names);
      const [na = names[0], nb = names.find(n => n !== na)] = parsePath(location.pathname)?.names ?? [];
      fetchInto(na, nb);
    }).catch(() => setMessage('서버에 연결하지 못했습니다.'));
  }, [fetchInto]);

  const submit = async (a: string, b: string) => {
    const got = await fetchInto(a, view === 'compare' ? b : undefined);
    if (got) go(hrefOf(view, got.a?.name, got.b?.name));
  };
  const follow = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); go(e.currentTarget.pathname);
  };
  const edit = (f: (c: Character) => Character) => setS(s => {
    const n = f(s.cur!);
    return n === s.cur ? s : { ...s, cur: n, hist: [...s.hist, s.cur!].slice(-UNDO) };
  });
  const undo = () => setS(s => ({ ...s, cur: s.hist.at(-1) ?? s.a, hist: s.hist.slice(0, -1) }));
  const reset = () => setS(s => ({ ...s, cur: s.a, hist: [] }));
  const toggle = (slot: string, open: boolean) => setS(s => {
    if (s.open.has(slot) === open) return s;
    const n = new Set(s.open);
    if (open) n.add(slot); else n.delete(slot);
    return { ...s, open: n };
  });
  const pick = (name: string) => { setQa(name); submit(name, qb); scrollTo(0, 0); };

  const { a, b, cur } = s;
  let hero, main = null;
  if (!route) hero = <div className="hero"><h2>없는 주소입니다</h2></div>;
  else if (!a || !cur) hero = <div className="hero"><h2>캐릭터 이름을 넣고 불러오세요</h2></div>;
  else if (view === 'lookup') { hero = <LookupHero c={a} />; main = <LookupMain c={a} onPick={pick} />; }
  else if (view === 'simulate') {
    hero = <SimulateHero base={a} cur={cur} />;
    main = <SimulateMain key={a.name} base={a} cur={cur} canUndo={s.hist.length > 0} edit={edit} onUndo={undo} onReset={reset} open={s.open} onToggle={toggle} market={market} />;
  } else if (!b) hero = <div className="hero"><h2>비교할 캐릭터를 불러오세요</h2></div>;
  else { hero = <CompareHero a={a} b={b} />; main = <CompareMain key={`${a.name}/${b.name}`} a={a} b={b} />; }

  return <>
    <header className="band">
      <div className="top">
        <h1>로아 저울</h1>
        <nav aria-label="화면">{(Object.keys(VIEWS) as View[]).map(v =>
          <a key={v} href={hrefOf(v, a?.name, b?.name)} aria-current={route && v === view ? 'page' : undefined} onClick={follow}>{VIEWS[v]}</a>)}</nav>
      </div>
      <form autoComplete="off" onSubmit={(e: FormEvent) => { e.preventDefault(); submit(qa, qb); }}>
        <label htmlFor="qa">캐릭터</label><input id="qa" list="names" maxLength={12} placeholder="캐릭터 이름" enterKeyHint="search" value={qa} onChange={e => setQa(e.target.value)} />
        <span hidden={view !== 'compare'}><label htmlFor="qb">비교할 캐릭터</label><input id="qb" list="names" maxLength={12} placeholder="비교할 캐릭터" enterKeyHint="search" value={qb} onChange={e => setQb(e.target.value)} /></span>
        <button>불러오기</button>
        <datalist id="names">{demo.map(n => <option key={n} value={n} />)}</datalist>
      </form>
      <p id="msg" role="status">{message}</p>
      <div>{hero}</div>
    </header>
    <main>{main}</main>
    <footer>
      {demo.length > 0 && <p>예시 모드입니다. 서버에 LOSTARK_JWT를 넣으면 실제 캐릭터를 조회합니다.</p>}
      <p>예상 전투력은 현재 전투력에 바꾼 항목의 비율만 곱한 추정치입니다. 동료·카드처럼 오픈 API에 없는 값은 지금 상태가 그대로 유지된다고 봅니다. 공식 계산식이 공개되지 않아, 2부 업데이트 이후 캐릭터의 수치만으로 계수를 추정했습니다.</p>
      <p>스마일게이트와 관계없는 비공식 팬 도구입니다.</p>
    </footer>
  </>;
}
