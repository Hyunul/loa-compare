{
  const E = self.Engine, $ = id => document.getElementById(id), DEMO = self.DEMO_DATA;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const n0 = x => Math.round(x).toLocaleString('ko-KR'), n2 = x => x.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sg = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
  const josa = w => { const c = w.charCodeAt(w.length - 1) - 0xAC00; return c >= 0 && c < 11172 ? (c % 28 ? '이' : '가') : '이(가)'; };
  const S = { view: 'simulate', a: null, b: null, cur: null, hist: [], open: new Set(), prices: null, priceAt: 0, priceBusy: false, priceMsg: DEMO ? '미리보기에서는 거래소 시세를 조회하지 않습니다.' : '거래소 시세를 불러오는 중입니다.' };
  const cache = new Map();
  let seq = 0;

  async function load(name) {
    name = name.trim();
    if (!name) throw Error('캐릭터 이름을 입력해 주세요.');
    if (DEMO) { const c = DEMO.find(c => c.name === name); if (!c) throw Error('이 미리보기에는 예시 캐릭터만 들어 있습니다.'); return c; }
    const hit = cache.get(name); if (hit && Date.now() - hit.at < 18e4) return hit.c;
    let r, j;
    try { r = await fetch('/api/character/' + encodeURIComponent(name)); j = await r.json(); } catch { throw Error('서버에 연결하지 못했습니다.'); }
    if (!r.ok) throw Error(j.detail || '조회하지 못했습니다.');
    cache.set(name, { at: Date.now(), c: j }); return j;
  }
  const say = t => { $('msg').textContent = t || ''; };
  const setA = c => { S.a = c; S.cur = c; S.hist = []; S.open.clear(); };

  /* ── 저울 ── */
  const COLOR = { gear: '#8fd3cf', refine: '#ffb38a', infusion: '#d9c2ff', gems: '#ffe08a', engraving: '#a9d18e', grid: '#8fb8ff', esther: '#8ff0e4', hidden: '#5f8d90' };
  function scale(la, lb, a, b, parts) {
    const ln = Math.log(b / a), th = Math.max(-11, Math.min(11, ln * (Math.abs(ln) < .15 ? 70 : 12) + Math.sign(ln) * .8));
    const side = [parts.filter(p => p.ln < -1e-5), parts.filter(p => p.ln > 1e-5)];
    const tot = side.map(s => s.reduce((x, p) => x + Math.abs(p.ln), 0)), k = Math.min(104 / Math.max(...tot, 1e-6), 1400);
    const dy = 140 * Math.sin(th * Math.PI / 180);
    const pan = (i, x, y, label) => {
      let top = 176;
      const blocks = side[i].map(p => {
        const h = Math.max(3, Math.abs(p.ln) * k); top -= h;
        return `<rect x="${x - 50}" y="${top}" width="100" height="${h - 1}" rx="2" fill="${COLOR[p.key]}"/>` + (h > 16 ? `<text x="${x}" y="${top + h / 2 + 4.5}" text-anchor="middle" font-size="13" fill="#062b2e">${esc(p.label)}</text>` : '');
      }).join('');
      return `<g class="pan" transform="translate(0 ${y})"><path d="M${x} 44 L${x - 60} 176 M${x} 44 L${x + 60} 176" stroke="#b9dcdc" stroke-width="1.5" fill="none"/>${blocks}<path d="M${x - 68} 176 h136 q-10 20 -40 20 h-56 q-30 0 -40 -20z" fill="#e3c7a1"/><path d="M${x - 68} 176 h136 l-3 5 h-130z" fill="#fff3df"/><text x="${x}" y="216" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">${esc(label)}</text></g>`;
    };
    return `<svg viewBox="0 0 440 268" role="img" aria-label="${esc(la)}와 ${esc(lb)}의 전투력 저울"><path d="M214 44h12l5 190h-22z" fill="#cda873"/><path d="M220 44h6l5 190h-11z" fill="#a98352"/><path d="M150 252q4-20 40-20h60q36 0 40 20z" fill="#e3c7a1"/>${pan(0, 80, -dy, la)}${pan(1, 360, dy, lb)}<g id="beam" transform="rotate(${th} 220 44)"><path d="M74 41 Q220 24 366 41 L366 47 Q220 40 74 47z" fill="#fff3df"/><path d="M74 44 Q220 34 366 44 L366 47 Q220 40 74 47z" fill="#cda873"/></g><circle cx="220" cy="38" r="9" fill="#ff8a4d"/></svg>`;
  }

  /* ── 공통 조각 ── */
  const who = c => `${esc(c.server)} · ${esc(c.cls)}${c.title ? ' · ' + esc(c.title) : ''} · 아이템 레벨 ${n2(c.itemLevel)}`;
  const nice = s => s.replace(/(귀걸이|반지)([12])/, '$1 $2');
  const lineTxt = l => `${esc(l.k)} +${l.pct ? l.v.toFixed(2) + '%' : n0(l.v)}`;
  const rankTxt = l => l.rank ? `<span class="r${esc(l.rank)}">${lineTxt(l)} (${esc(l.rank)})</span>` : lineTxt(l);   // 마력 주입 옵션: 등급 색과 이름
  const low = c => c.combatPower < E.MIN_CP ? `<p class="note">전투력 ${n0(E.MIN_CP)} 미만은 검증한 표본이 없어 예상이 크게 빗나갈 수 있습니다.</p>` : '';
  const warn = c => low(c) + (c.problems?.length ? `<p class="note">${c.problems.map(esc).join(' ')} 이 캐릭터는 결과가 부정확할 수 있습니다.</p>` : '');

  const V = {
    lookup() {
      const c = S.a, s = c.stats;
      $('hero').innerHTML = `<div class="hero"><div><h2>${esc(c.name)}</h2><p>${who(c)}</p><div class="big">${n2(c.combatPower)}</div><p>전투력</p></div>${breakdown(c)}</div>`;
      $('main').innerHTML = warn(c) + `<dl class="facts">${[['기본 공격력', n0(c.baseAttack)], ['공격력', n0(c.attack)], ['치명', s['치명']], ['특화', s['특화']], ['신속', s['신속']], ['기량', s['기량']]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
<h3>장비 16부위</h3><div class="gear">${c.gear.map(g => `<div class="item"><b>${nice(esc(g.slot))}</b><span><b class="g${esc(g.grade)}">${esc(g.grade)}</b> Lv.${g.itemLevel}${g.refine != null ? ` · <span class="step">재련 ${g.refine}</span>` : ''}${g.honing ? ` · 연마 ${g.honing}` : ''}${g.infusion ? ` · 위상 ${g.infusion.phase}` : ''}</span>${g.infusion ? `<small>${g.infusion.lines.map(rankTxt).join(' / ')}</small>` : ''}${g.hone_lines.length ? `<small>${g.hone_lines.map(lineTxt).join(' / ')}</small>` : ''}</div>`).join('')}</div>
<h3>각인</h3><ul class="chips">${c.engravings.map(e => `<li><b>${esc(e.name)}</b> 각인서 ${e.books}단계${e.slot ? ` · 슬롯 Lv.${e.slot}` : ''}</li>`).join('')}</ul>
<h3>보석</h3><ul class="chips">${c.gems.map(g => `<li><b>${g.level}</b> ${esc(g.kind)} · ${esc(g.skill)}</li>`).join('')}</ul>
<h3>아크 그리드</h3><ul class="chips">${c.grid.cores.map(k => `<li><b class="g${esc(k.grade)}">${esc(k.name)}</b> ${k.point}P</li>`).join('')}${Object.entries(c.grid.effects).map(([k, v]) => `<li>${esc(k)} Lv.${v}</li>`).join('')}</ul><div id="sib"></div>`;
      if (!DEMO) sib(c.name);
    },

    compare() {
      const a = S.a, b = S.b;
      if (!b) { $('hero').innerHTML = `<div class="hero"><h2>비교할 캐릭터를 불러오세요</h2></div>`; $('main').innerHTML = ''; return; }
      const x = E.explain(a, b), all = [...x.parts, { key: 'hidden', label: '식 밖의 차이', ...x.hidden }], hi = b.combatPower >= a.combatPower ? b : a, lo = hi === a ? b : a;
      $('hero').innerHTML = `<div class="hero"><div><div class="pair">${[a, b].map(c => `<div><h2>${esc(c.name)}</h2><p>${esc(c.cls)}<br>Lv.${n2(c.itemLevel)}</p><div class="big">${n0(c.combatPower)}</div></div>`).join('')}</div><p class="gain">${a === b ? '같은 캐릭터입니다' : `${esc(hi.name)}${josa(hi.name)} ${(hi.combatPower / lo.combatPower).toFixed(2)}배`}</p></div>${scale(a.name, b.name, a.combatPower, b.combatPower, all)}</div>`;
      const mx = Math.max(...all.map(p => Math.abs(p.ln)), .01);
      const rows = E.SLOTS.map(s => [s, a.gear.find(g => g.slot === s), b.gear.find(g => g.slot === s)]);
      const cell = g => g ? `${g.itemLevel}` : '–', sub = g => !g ? '' : g.refine != null ? `재련 ${g.refine}` : g.infusion ? `위상 ${g.infusion.phase}` : '';
      const cls = (p, q) => p && q && p.itemLevel > q.itemLevel, key = g => g ? (g.refine ?? g.infusion?.phase ?? 0) : 0, k2 = (p, q) => key(p) > key(q);
      const differs = (p, q, f) => p?.itemLevel !== q?.itemLevel && f === 'level' || JSON.stringify(E.effects(p)[f]) !== JSON.stringify(E.effects(q)[f]);
      const td = (s, p, q, f, win, text) => { const d = differs(p, q, f); return `<td class="${win ? 'w' : ''}${d ? ' d' : ''}"${d ? ` tabindex="0" data-tip="${s}|${f}" aria-describedby="tip"` : ''}><span>${text || (d ? '–' : '')}</span></td>`; };
      const avg = (c, f) => { const v = f(c); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : 0; };
      const etc = [['보석 평균 레벨', c => avg(c, c => c.gems.map(g => g.level)).toFixed(1)], ['각인서 합계', c => c.engravings.reduce((p, e) => p + e.books, 0)], ['각인 슬롯 합계', c => c.engravings.reduce((p, e) => p + e.slot, 0)], ['코어 포인트 합계', c => c.grid.cores.reduce((p, e) => p + e.point, 0)], ...Object.keys(E.T.grid).map(k => [`${k} (아크 그리드)`, c => c.grid.effects[k] || 0])];
      $('main').innerHTML = `${a.role === 'support' || b.role === 'support' ? '<p class="note">서포터는 전투력 산정 방식이 달라 요인별 몫이 맞지 않습니다. 장비 대조만 참고하세요.</p>' : ''}<div class="cols"><section><h3>어디서 차이가 나는가</h3><p class="note">왼쪽은 ${esc(a.name)}, 오른쪽은 ${esc(b.name)}의 우위입니다. 다른 조건이 같을 때 그 요소 하나가 만드는 전투력 차이라서, 모두 곱하면 전체 차이가 됩니다.</p><ul class="bars">${all.map(p => { const w = Math.abs(p.ln) / mx * 50; return `<li${p.key === 'hidden' ? ' class="h"' : ''}><span>${p.label}</span><span class="t"><i class="${p.ln > 0 ? 'b' : ''}" data-l="${p.ln > 0 ? 50 : 50 - w}" data-w="${w}"></i></span><span class="n">${(Math.exp(Math.abs(p.ln)) * 100 - 100).toFixed(1)}%</span></li>`; }).join('')}</ul><p class="note"><br>식 밖의 차이는 동료·카드 등 API로 볼 수 없는 값과 계산 오차입니다.</p></section>
<section><h3>세팅 수치</h3><table>${etc.map(([l, f]) => { const p = f(a), q = f(b); return `<tr><td${+p > +q ? ' class="w"' : ''}>${p}</td><td></td><td>${l}</td><td${+q > +p ? ' class="w"' : ''}>${q}</td></tr>`; }).join('')}</table></section></div>
<h3>부위별 대조</h3><p class="note">점선 밑줄이 있는 칸은 두 캐릭터의 효과가 다른 곳입니다. 마우스를 올리거나 누르면 효과가 나옵니다.</p><div class="scroll"><table><tr><th>${esc(a.name)}</th><th></th><th>부위</th><th></th><th>${esc(b.name)}</th></tr>${rows.map(([s, p, q]) => `<tr>${td(s, p, q, 'step', k2(p, q), sub(p))}${td(s, p, q, 'level', cls(p, q), cell(p))}<td>${nice(s)}</td>${td(s, p, q, 'level', cls(q, p), cell(q))}${td(s, p, q, 'step', k2(q, p), sub(q))}</tr>`).join('')}</table></div>`;
    },

    simulate() {
      const o = S.a, c = S.cur;
      if (o.role === 'support') { $('hero').innerHTML = `<div class="hero"><div><h2>${esc(o.name)}</h2><p>${who(o)}</p></div></div>`; $('main').innerHTML = '<p class="note">서포터 전투력은 산정 방식이 달라 아직 시뮬레이션을 지원하지 않습니다. 조회와 대조는 쓸 수 있습니다.</p>'; return; }
      const p = E.predict(o, c), changed = c !== o, x = E.explain(o, { ...c, combatPower: p.cp });
      $('hero').innerHTML = `<div class="hero"><div><h2>${esc(o.name)}</h2><p>${who(o)}</p><div class="big">${n0(p.cp)}</div><p class="gain">${changed ? `${sg(p.gain, 0).replace(/\d+/, d => (+d).toLocaleString('ko-KR'))} (${sg(p.pct, 2)}%)` : '아래에서 단계를 바꿔 보세요'}</p>${changed ? `<p>90% 범위 ${n0(p.lo)} ~ ${n0(p.hi)}</p>` : ''}</div>${scale('지금 ' + n0(o.combatPower), '예상 ' + n0(p.cp), o.combatPower, p.cp, x.parts)}</div>`;
      const st = (act, val, was, label) => `<span class="st"><button type="button" data-a="${act}" data-d="-1" aria-label="${label} 내리기">−</button><output class="${val !== was ? 'ch' : label === '재련' ? 'step' : ''}"><small>${label}</small>${val}</output><button type="button" data-a="${act}" data-d="1" aria-label="${label} 올리기">+</button></span>`;
      const OPT = [...E.LINE_KINDS, '없음'], val = (k, v) => lineTxt({ k, v, pct: k.startsWith('스킬') }).slice(esc(k).length + 1);
      /* 등급마다 수치가 고정이라 고르기만 한다. 표에 없는 수치면 '현재 값'으로 남겨 둔다 */
      const rankSel = (g, l, id, at, k) => {
        const n = g.infusion?.phase || 1, known = E.LINE_KINDS.includes(l.k), hit = known && E.lineValue(g.slot, n, l.k, l.rank) === l.v;
        return `<select id="${id}" data-l="${at}" aria-label="${k + 1}번째 등급"${known ? (hit ? ` class="r${esc(l.rank)}"` : '') : ' disabled'}>${!known ? `<option value="${esc(l.rank)}">–</option>` : (hit ? '' : `<option value="" selected>현재 값 ${val(l.k, l.v)}</option>`) + E.RANKS.map(r => `<option class="r${r}" value="${r}"${hit && r === l.rank ? ' selected' : ''}>${r} ${val(l.k, E.lineValue(g.slot, n, l.k, r))}</option>`).join('')}</select>`;
      };
      const gear = c.gear.map((g, i) => {
        const w = o.gear[i], inf = E.INFUSE_SLOTS.includes(g.slot), L = [0, 1, 2].map(k => g.infusion?.lines[k] || { k: '없음', v: 0 });
        return `<div class="ctl"><b class="g${esc(g.grade)}">${nice(esc(g.slot))}</b>${st('itemLevel|' + g.slot, g.itemLevel, w.itemLevel, '레벨')}${g.refine != null ? st('refine|' + g.slot, g.refine, w.refine, '재련') : ''}${inf ? st('phase|' + g.slot, g.infusion?.phase || 0, w.infusion?.phase || 0, '위상') : ''}${inf ? `<details data-o="${g.slot}"${S.open.has(g.slot) ? ' open' : ''}><summary>마력 효과 ${L.filter(l => l.k !== '없음' && OPT.includes(l.k)).map(rankTxt).join(' / ') || '없음'}</summary>${L.map((l, k) => { const key = OPT.includes(l.k) ? l.k : '없음'; return `<div class="ln"><select id="k-${E.SLOTS.indexOf(g.slot)}-${k}" data-l="${g.slot}|${k}" aria-label="${k + 1}번째 효과">${OPT.map(v => `<option${v === key ? ' selected' : ''}>${v}</option>`).join('')}</select>${rankSel(g, l, `v-${E.SLOTS.indexOf(g.slot)}-${k}`, `${g.slot}|${k}`, k)}</div>`; }).join('')}<p class="note">등급별 수치는 위상 단계마다 정해져 있습니다. 위상을 바꾸면 수치도 그 단계에 맞춰 바뀝니다.</p></details>` : ''}</div>`;
      }).join('');
      $('main').innerHTML = warn(o) + `<div class="stick"><span>예상 전투력</span><strong>${n0(p.cp)}</strong><span class="${p.gain < 0 ? 'dn' : 'up'}">${changed ? sg(p.pct, 2) + '%' : '변경 없음'}</span><span><button type="button" id="undo"${S.hist.length ? '' : ' disabled'}>되돌리기</button><button type="button" id="reset"${changed ? '' : ' disabled'}>처음으로</button></span></div>
<div class="cols"><section><h3>장비 · 재련 · 마력 주입</h3><div class="pre"><button type="button" data-p="refine">재련 모두 25</button><button type="button" data-p="phase">위상 모두 11</button><button type="button" data-p="gem">보석 모두 12</button><button type="button" data-p="slot">각인 슬롯 모두 7</button></div>${gear}
<h3>각인</h3>${c.engravings.map((e, i) => `<div class="ctl"><b class="wide">${esc(e.name)}</b>${st('eng|' + i + '|books', e.books, o.engravings[i].books, '각인서')}${st('eng|' + i + '|slot', e.slot, o.engravings[i].slot, '슬롯')}</div>`).join('')}
<h3>보석</h3>${c.gems.map((g, i) => `<div class="ctl"><b class="wide">${esc(g.skill)} (${esc(g.kind)})</b>${st('gem|' + i, g.level, o.gems[i].level, '레벨')}</div>`).join('')}
<h3>아크 그리드</h3>${c.grid.cores.map((k, i) => `<div class="ctl"><b class="wide g${esc(k.grade)}">${esc(k.name)}</b>${st('core|' + i, k.point, o.grid.cores[i].point, '포인트')}</div>`).join('')}${Object.keys(E.T.grid).map(k => `<div class="ctl"><b class="wide">젬 ${k}</b>${st('fx|' + k, c.grid.effects[k] || 0, o.grid.effects[k] || 0, '레벨')}</div>`).join('')}</section>
<section id="next"></section></div>`;
      paintNext(); loadPrices();
    },
  };

  /* ── 추천 스펙업 ── 거래소 시세는 늦게 오므로 이 칸만 따로 그린다 */
  const man = x => x < 1e4 ? n0(x) : (x / 1e4).toLocaleString('ko-KR', { maximumFractionDigits: x < 1e6 ? 1 : 0 }) + '만';
  function paintNext() {
    const box = $('next'); if (!box) return;
    const P = S.prices, { priced, unpriced } = E.recommend(E.nextSteps(S.cur), P), a = priced.slice(0, 10), b = unpriced.slice(0, P ? 8 : 12);
    const row = (s, i) => `<li><button type="button" data-n="${i}"><span>${nice(esc(s.label))}${s.same > 1 ? ` 외 ${s.same - 1}개` : ''}</span><em>+${s.pct.toFixed(2)}%</em><small>${esc(s.detail)}${s.gold ? ` · ${s.how}` : ''}</small><small>+${n0(s.gain)}</small>${s.gold ? `<strong>${n0(s.gold)} 골드</strong><small>1%당 ${man(s.perPct)} 골드</small>` : ''}</button></li>`;
    const list = (l, at) => `<ul class="next">${l.map((s, i) => row(s, at + i)).join('')}</ul>`;
    const f = box.contains(document.activeElement) && document.activeElement.dataset.n;
    S.steps = [...a, ...b];
    box.innerHTML = (P ? `<h3>추천 스펙업, 골드 효율 순</h3><p class="note">전투력 1%를 올리는 데 드는 골드가 적은 순서입니다. ${new Date(P.at * 1000).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })} 거래소 최저가로 계산해, 여러 개를 사면 더 들 수 있습니다. 레벨이 같은 보석은 하나로 묶었고 금액은 1개를 올리는 값입니다. 가지고 있는 재료와 귀속 보석은 반영하지 않았습니다. 누르면 적용됩니다.</p>${a.length ? list(a, 0) : '<p class="note">시세로 계산할 수 있는 보석·각인서 단계가 남아 있지 않습니다.</p>'}` : '')
      + (P && !b.length ? '' : `<h3>${P ? '골드를 계산할 수 없는 수단' : '다음 한 단계'}, 효과 큰 순</h3><p class="note">${P ? '필요한 재료 수량이나 시세를 확인하지 못해 금액을 표시하지 않았습니다.' : `한 단계만 올렸을 때의 예상 증가량입니다. ${esc(S.priceMsg)} 누르면 적용됩니다.`}</p>${list(b, a.length)}`);
    if (f) box.querySelector(`[data-n="${f}"]`)?.focus({ preventScroll: true });
  }
  async function loadPrices() {
    if (DEMO || S.priceBusy || Date.now() - S.priceAt < 6e5) return;
    S.priceBusy = true;
    try {
      const r = await fetch('/api/prices'), j = await r.json();
      if (r.ok) S.prices = j; else S.priceMsg = j.detail || '거래소 시세를 불러오지 못했습니다.';
      S.priceAt = r.ok || r.status === 404 ? Date.now() : Date.now() - 54e4;   // 실패하면 1분 뒤에 다시 시도한다
    } catch { S.priceMsg = '거래소 시세를 불러오지 못했습니다.'; S.priceAt = Date.now() - 54e4; }
    S.priceBusy = false; paintNext();
  }

  /* 조회 화면: 이 캐릭터의 전투력에서 각 요소가 얹은 몫 */
  function breakdown(c) {
    const t = E.terms(E.groups(c)), K = E.COEF, base = E.baseAttack(E.groups(c));
    const without = f => Math.log(base / E.baseAttack(E.groups({ ...c, ...f })));
    const rows = [['refine', '재련', without({ gear: c.gear.map(g => ({ ...g, amp: 0 })) })],
      ['infusion', '마력 주입', without({ gear: c.gear.map(g => ({ ...g, infusion: null })) }) + K.sp[0] * t.sp + K.sd[0] * t.sd],
      ['gems', '보석', without({ gems: [] }) + K.gem[0] * t.gem],
      ['grid', '아크 그리드', without({ grid: { ...c.grid, cores: [] } }) + t.atk + t.dmg + t.core],
      ['engraving', '각인 단계', t.eng], ...(t.esther ? [['esther', '에스더 무기', K.esther[0]]] : [])].map(([key, l, v]) => ({ key, l, pct: Math.exp(v) * 100 - 100 })).sort((a, b) => b.pct - a.pct);
    const mx = Math.max(...rows.map(r => r.pct), 1);
    return `<svg viewBox="0 0 440 ${rows.length * 44 + 26}" role="img" aria-label="성장 요소별 전투력 증가 효과"><text x="0" y="14" font-size="14" fill="#b9dcdc">요소별로 얹은 전투력 (추정)</text>${rows.map((r, i) => `<text x="0" y="${i * 44 + 48}" font-size="15" fill="#fff">${r.l}</text><rect x="92" y="${i * 44 + 30}" width="${270 * r.pct / mx}" height="26" rx="3" fill="${COLOR[r.key]}"/><text x="${98 + 270 * r.pct / mx}" y="${i * 44 + 49}" font-size="15" font-weight="700" fill="#fff">+${r.pct.toFixed(0)}%</text>`).join('')}</svg>`;
  }

  async function sib(name) {
    try {
      const r = await fetch('/api/siblings/' + encodeURIComponent(name)); if (!r.ok) return;
      const l = await r.json(); if (!l.length || S.a.name !== name || !$('sib')) return;
      $('sib').innerHTML = `<h3>원정대</h3><div class="chips">${l.slice(0, 24).map(s => `<button type="button" data-c="${esc(s.name)}"><b>${esc(s.name)}</b> ${esc(s.cls)} ${n0(s.itemLevel)}</button>`).join('')}</div>`;
    } catch { /* 원정대 목록은 없어도 화면이 동작한다 */ }
  }

  /* 부위별 대조 툴팁. 표가 가로 스크롤 상자 안이라 잘리지 않게 body에 하나만 띄운다 */
  const tip = document.createElement('div');
  tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.append(tip);
  let tipAt = null;
  const placeTip = () => {
    if (!tipAt) return;
    const r = tipAt.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, below = r.bottom + 6;
    tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, document.documentElement.clientWidth - w - 8)) + 'px';
    tip.style.top = (below + h > innerHeight - 8 && r.top - h - 6 >= 8 ? r.top - h - 6 : below) + 'px';
  };
  const stepCls = x => x.title.startsWith('재련') ? ' class="step"' : '';
  const hideTip = () => { tipAt = null; tip.hidden = true; };
  const showTip = e => {
    const t = e.target.closest('[data-tip]'); if (!t || t === tipAt) return;
    const [s, f] = t.dataset.tip.split('|');
    tip.innerHTML = `<b>${nice(s)}</b><div>${[S.a, S.b].map(c => {
      const g = c.gear.find(g => g.slot === s), secs = E.effects(g)[f];
      return `<section><strong>${esc(c.name)}</strong>${g && f === 'level' ? `<p>${esc(g.grade)} Lv.${g.itemLevel}</p>` : ''}${secs.map(x => `<small${stepCls(x)}>${x.title}</small>${x.lines.map(l => `<p${stepCls(x)}>${rankTxt(l)}</p>`).join('') || '<p>없음</p>'}`).join('') || (g && f === 'level' ? '' : '<p>없음</p>')}</section>`;
    }).join('')}</div>`;
    tipAt = t; tip.hidden = false; placeTip();
  };

  const bars = () => document.querySelectorAll('[data-l][data-w]').forEach(i => { i.style.left = i.dataset.l + '%'; i.style.width = i.dataset.w + '%'; });

  function draw() {
    hideTip();
    const key = document.activeElement?.dataset?.a && [document.activeElement.dataset.a, document.activeElement.dataset.d];
    document.querySelectorAll('nav a').forEach(a => a.dataset.v === S.view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    $('second').hidden = S.view !== 'compare';
    if (S.a) V[S.view]();
    else { $('hero').innerHTML = '<div class="hero"><h2>캐릭터 이름을 넣고 불러오세요</h2></div>'; $('main').innerHTML = ''; }
    bars();
    if (key) document.querySelector(`[data-a="${CSS.escape(key[0])}"][data-d="${key[1]}"]`)?.focus({ preventScroll: true });
  }
  const set = n => { if (n === S.cur) return; S.hist.push(S.cur); if (S.hist.length > 200) S.hist.shift(); S.cur = n; draw(); };
  const route = () => { const v = location.hash.slice(1); S.view = V[v] ? v : 'simulate'; draw(); };

  $('find').addEventListener('submit', async e => {
    e.preventDefault(); const me = ++seq; say('불러오는 중…');
    try {
      const [a, b] = await Promise.all([load($('qa').value), S.view === 'compare' ? load($('qb').value) : S.b]);
      if (me !== seq) return; if (!S.a || a.name !== S.a.name || a.combatPower !== S.a.combatPower) setA(a); S.b = b; say(''); draw();
    } catch (x) { if (me === seq) say(x.message); }
  });
  $('main').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return; const c = S.cur, d = +t.dataset.d;
    if (t.id === 'undo') { S.cur = S.hist.pop() || S.a; return draw(); }
    if (t.id === 'reset') { S.hist = []; S.cur = S.a; return draw(); }
    if (t.dataset.c) { $('qa').value = t.dataset.c; $('find').requestSubmit(); return scrollTo(0, 0); }
    if (t.dataset.n) return set(S.steps[+t.dataset.n].state);
    if (t.dataset.p) {
      let n = c;
      if (t.dataset.p === 'refine') for (const g of c.gear) if (g.refine != null && g.refine < 25) n = E.edit.refine(n, g.slot, 25);
      if (t.dataset.p === 'phase') for (const s of E.INFUSE_SLOTS) if ((c.gear.find(g => g.slot === s)?.infusion?.phase || 0) < 11) n = E.edit.phase(n, s, 11);
      if (t.dataset.p === 'gem') c.gems.forEach((g, i) => { if (g.level < 12) n = E.edit.gem(n, i, 12); });
      if (t.dataset.p === 'slot') c.engravings.forEach((g, i) => { if (g.slot < 7) n = E.edit.engraving(n, i, 'slot', 7); });
      return set(n);
    }
    if (!t.dataset.a) return;
    const [k, i, f] = t.dataset.a.split('|'), g = c.gear.find(g => g.slot === i);
    set({ itemLevel: () => E.edit.itemLevel(c, i, g.itemLevel + d * 5), refine: () => E.edit.refine(c, i, g.refine + d), phase: () => E.edit.phase(c, i, (g.infusion?.phase || 0) + d),
      eng: () => E.edit.engraving(c, i, f, c.engravings[i][f] + d), gem: () => E.edit.gem(c, i, c.gems[i].level + d), core: () => E.edit.core(c, i, 'point', c.grid.cores[i].point + d), fx: () => E.edit.gridLevel(c, i, (c.grid.effects[i] || 0) + d) }[k]());
  });
  $('main').addEventListener('change', e => {
    const l = e.target.dataset.l; if (!l) return; const [s, i] = l.split('|'), n = E.SLOTS.indexOf(s);
    set(E.edit.line(S.cur, s, +i, $(`k-${n}-${i}`).value, $(`v-${n}-${i}`).value || '최하급'));   // 등급이 없던 줄은 최하급에서 시작
  });
  $('main').addEventListener('toggle', e => { const o = e.target.dataset?.o; if (o) e.target.open ? S.open.add(o) : S.open.delete(o); }, true);
  for (const v of ['pointerover', 'focusin']) $('main').addEventListener(v, showTip);
  for (const v of ['pointerout', 'focusout']) $('main').addEventListener(v, e => { if (tipAt && !tipAt.contains(e.relatedTarget)) hideTip(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
  addEventListener('scroll', placeTip, true); addEventListener('resize', placeTip);
  addEventListener('hashchange', route);

  const start = async saved => {
    let names = [];
    if (DEMO) { names = DEMO.map(c => c.name); $('mode').textContent = '미리보기입니다. 화면의 캐릭터와 수치는 예시이며 실제 조회는 서버를 켜야 됩니다.'; }
    else try { const s = await (await fetch('/api/status')).json(); names = s.names; if (s.demo) $('mode').textContent = '예시 모드입니다. 서버에 LOSTARK_JWT를 넣으면 실제 캐릭터를 조회합니다.'; } catch { say('서버에 연결하지 못했습니다.'); }
    $('names').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
    if (names.length) {
      const a = names.includes(saved?.a) ? saved.a : names[0], b = names.includes(saved?.b) ? saved.b : names[1];
      $('qa').value = a; $('qb').value = b;
      try { [S.a, S.b] = await Promise.all([load(a), load(b)]); S.cur = saved?.cur || S.a; } catch (x) { say(x.message); }
    }
    route();
  };
  const hot = self.claude?.hot;
  hot?.snapshot?.(() => ({ a: S.a?.name, b: S.b?.name, cur: S.cur !== S.a ? S.cur : null }));
  hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
