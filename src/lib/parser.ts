/* 로스트아크 오픈 API V11 응답 → 화면과 계산 엔진이 쓰는 한 가지 모양으로 변환.
 *
 * V11에서 /cards, /gems 가 사라지고 보석은 combat-skills 안(DamageGem/HasteGem)으로 옮겨졌다.
 * 재련 단계·연마 효과·마력 주입은 별도 필드가 부족해 Tooltip 문구에서 읽는다.
 */
import type { Engraving, Gear, Gem, Grid, Line, Parsed } from './types.ts';

/** 검증되지 않은 API 응답. 필드가 빠지거나 null일 수 있다 */
export type Raw = Record<string, any>;
type Rows = Raw[] | null | undefined;

const SUPPORT_ONLY = new Set(['절실한 구원', '축복의 오라', '만개', '해방자']);
const KIND = [['투구', '투구'], ['견갑', '견갑'], ['어깨', '견갑'], ['상의', '상의'], ['하의', '하의'], ['장갑', '장갑'],
  ['완갑', '완갑'], ['허리띠', '허리띠'], ['성물', '성물'], ['인장', '인장'], ['목걸이', '목걸이'],
  ['귀걸이', '귀걸이'], ['반지', '반지'], ['팔찌', '팔찌'], ['무기', '무기']];
const REFINE = new Set(['무기', '완갑', '투구', '견갑', '상의', '하의', '장갑']);
const NUM = '([\\d,]+(?:\\.\\d+)?)';
/* 마력 주입·연마 옵션의 등급은 문구에 없고 수치의 글자색으로만 온다. 연마는 색 앞에 #이 없다 */
const RANK: Record<string, string> = { FE9600: '최상급', CE43FC: '상급', '00B5FF': '중급', '91FE02': '하급', FFFFFF: '최하급' };
const COLORED = /<font color=\W{0,3}([0-9a-f]{6})\W{0,2}>(\+[\d,.]+%?)<\/font>/gi;
const EFFECT = new RegExp(`^([가-힣][가-힣 /]*?) \\+${NUM}(%?)$`);
const BASE_ATTACK = new RegExp(`기본 공격력은 ${NUM}`);
const MAIN_PCT = new RegExp(`(?:힘|민첩|지능) \\+${NUM}%`);

const toNum = (s: string) => Number(s.replaceAll(',', '')) || 0;
export function num(s: unknown): number {
  const m = /-?[\d,]+(?:\.\d+)?/.exec(String(s || ''));
  return m ? toNum(m[0]) : 0;
}
const int = (s: unknown) => Math.trunc(Number(s) || 0);

export function clean(s: string): string {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/[ \t\xa0]+/g, ' ').trim();
}

function texts(node: unknown): string[] {
  if (typeof node === 'string') { const t = clean(node); return t ? [t] : []; }
  return node && typeof node === 'object' ? Object.values(node).flatMap(texts) : [];
}

/** Tooltip(JSON 문자열)의 모든 문구를 줄 단위로 편다. */
function tooltipLines(tooltip: string | null | undefined): string[] {
  if (!tooltip) return [];
  let node: unknown;
  try { node = JSON.parse(tooltip); } catch { node = tooltip; }
  return texts(node).flatMap(t => t.split('\n')).map(l => l.trim()).filter(Boolean);
}

function effect(line: string): Line | null {
  const m = EFFECT.exec(line);
  return m && { k: m[1], v: toNum(m[2]), pct: !!m[3] };
}

export function parseGear(item: Raw): Gear | null {
  // 태그를 지우기 전에 수치의 글자색을 "+0.80% #FE9600"처럼 줄 끝에 남긴다
  const lines = tooltipLines((item.Tooltip || '').replace(COLORED, '$2 #$1'));
  const lv = /아이템 레벨 (\d+)/.exec(lines.join('\n'));
  if (!lv) return null;  // 아바타·보주·나침반 등
  const find = (s: string) => KIND.find(([key]) => s.includes(key))?.[1];
  const kind = find(`${item.Type || ''} ${item.Name || ''}`) ?? find(lines.slice(0, 4).join(' ')) ?? '무기';

  // 구간: [재련] / [연마] / [마력 주입] 머리글이 나오면 그 뒤 줄이 해당 구간에 속한다
  let section = 'base', refine: number | null = null, phase = 0, honing = 0, amp = 0, base = 0, weapon = 0, main = 0, bonus = 0;
  const hone: Line[] = [], infuse: Line[] = [];
  for (const line of lines) {
    const head = /^\[(재련|연마|마력 주입)\](?: 위상)? ?(\d+)단계/.exec(line);
    if (head) {
      section = head[1];
      const n = Number(head[2]);
      if (section === '재련') refine = n; else if (section === '연마') honing = n; else phase = n;
      continue;
    }
    if (line === '위상 기본 효과') { section = '위상'; continue; }
    if (line === '마력 주입 효과') { section = '마력 주입'; continue; }
    const at = line.indexOf(' #'), e = effect(at < 0 ? line : line.slice(0, at));
    if (!e) continue;
    const rank = (at < 0 ? null : RANK[line.slice(at + 2).toUpperCase()]) ?? null;
    if (section === 'base') {
      if (e.k === '무기 공격력' && !e.pct) weapon = e.v;
      else if (['힘', '민첩', '지능'].includes(e.k) && !e.pct) main = Math.max(main, e.v);
      else if (e.k === '장비 기본 효과') bonus = e.v;  // 에스더 무기
    } else if (section === '재련') { if (e.k === '공격 증폭력') amp = e.v; }
    else if (section === '연마') hone.push(rank ? { ...e, rank } : e);
    else if (section === '위상') { if (e.k === '기본 공격력') base = e.v; }
    else infuse.push({ ...e, rank });
  }
  if (refine === null && REFINE.has(kind)) refine = int(item.EnhanceLevel);
  return { slot: kind, name: item.Name || '', grade: item.Grade || '', icon: item.Icon || '',
    itemLevel: Number(lv[1]), refine, amp, honing, weaponAtk: weapon, mainStat: main, bonus, hone_lines: hone,
    infusion: phase ? { phase, base, lines: infuse } : null };
}

function gearList(equipment: Rows): Gear[] {
  const seen: Record<string, number> = {};
  return (equipment || []).flatMap(it => {
    const g = parseGear(it);
    if (!g) return [];
    if (g.slot === '귀걸이' || g.slot === '반지') { seen[g.slot] = (seen[g.slot] || 0) + 1; g.slot += seen[g.slot]; }
    return [g];
  });
}

/** 겉옷(덧입기)에 가려진 아바타는 능력치가 적용되지 않는다. */
function avatarPct(avatars: Rows): number {
  const best = new Map<string, number>();
  for (const a of avatars || []) {
    const text = tooltipLines(a.Tooltip).join('\n'), m = MAIN_PCT.exec(text);
    if (!m || text.includes('적용되지 않는 상태')) continue;
    const t = a.Type || a.Name || '';
    best.set(t, Math.max(best.get(t) ?? 0, toNum(m[1])));
  }
  return Number([...best.values()].reduce((a, b) => a + b, 0).toFixed(2));
}

function gemList(skills: Rows): Gem[] {
  const out: Gem[] = [];
  for (const s of skills || []) for (const [key, kind] of [['DamageGem', '피해'], ['HasteGem', '가속']]) {
    const gem = s[key];
    if (!gem) continue;
    const level = Math.trunc(num(gem.Level) || num(clean(gem.Name || '')));
    if (level >= 1 && level <= 12) out.push({ skill: s.Name || '', kind, level, icon: gem.Icon || '' });
  }
  return out;
}

const engravingList = (node: Raw | null | undefined): Engraving[] => ((node?.Effects || []) as Raw[]).map(e => ({
  name: e.Name || '', grade: e.Grade || '', books: Math.min(4, int(e.Level)), slot: Math.min(7, int(e.EnhanceLevel)), desc: clean(e.Description || '') }));

function gridOf(node: Raw | null | undefined): Grid {
  const cores = ((node?.Slots || []) as Raw[]).map(s => {
    const name = clean(s.Name || '');
    return { name: name.replace(/^.*코어 ?: ?/, ''), kind: name.split(' 코어')[0], grade: s.Grade || '', point: int(s.Point), icon: s.Icon || '' };
  });
  return { cores, effects: Object.fromEntries(((node?.Effects || []) as Raw[]).map(e => [(e.Name || '').trim(), int(e.Level)])) };
}

export function parse(raw: Raw): Parsed {
  const p: Raw = raw.ArmoryProfile || {}, stats: Record<string, number> = { 치명: 0, 특화: 0, 신속: 0, 기량: 0 };
  let attack = 0, baseAttack = 0, hp = 0;
  for (const s of (p.Stats || []) as Raw[]) {
    const v = num(s.Value);
    if (Object.hasOwn(stats, s.Type)) stats[s.Type] = Math.trunc(v);
    else if (s.Type === '최대 생명력') hp = v;
    else if (s.Type === '공격력') {
      attack = v;
      const m = BASE_ATTACK.exec(((s.Tooltip || []) as string[]).map(clean).join(' '));
      baseAttack = m ? toNum(m[1]) : v;
    }
  }
  const title = clean(raw.ArkPassive?.Title || '');
  return {
    name: p.CharacterName || '', server: p.ServerName || '', cls: p.CharacterClassName || '',
    title, role: SUPPORT_ONLY.has(title) ? 'support' : 'dealer',
    guild: p.GuildName || '', charLevel: p.CharacterLevel || 0, expedition: p.ExpeditionLevel || 0,
    itemLevel: num(p.ItemAvgLevel), combatPower: num(p.CombatPower),
    image: p.CharacterImage || '', attack, baseAttack, hp, stats,
    avatarPct: avatarPct(raw.ArmoryAvatars), gear: gearList(raw.ArmoryEquipment),
    gems: gemList(raw.ArmorySkills), engravings: engravingList(raw.ArmoryEngraving), grid: gridOf(raw.ArkGrid),
  };
}

/** 시뮬레이션에 필요한데 읽지 못한 항목. 게임 패치로 문구가 바뀌면 여기서 드러난다. */
export function problems(c: Parsed): string[] {
  const out: string[] = [], slots = (f: (g: Gear) => unknown) => c.gear.filter(f).map(g => g.slot).join(', ');
  if (!c.combatPower) out.push('전투력 값이 비어 있습니다.');
  if (c.gear.length !== 16) out.push(`장비 16부위 중 ${c.gear.length}부위만 읽었습니다.`);
  const noBase = slots(g => !(g.weaponAtk || g.mainStat)), noAmp = slots(g => g.refine && !g.amp);
  if (noBase) out.push('기본 효과를 읽지 못한 부위: ' + noBase);
  if (noAmp) out.push('공격 증폭력을 읽지 못한 부위: ' + noAmp);
  if (c.gems.length < 11) out.push(`보석 11개 중 ${c.gems.length}개만 읽었습니다.`);
  if (c.engravings.length !== 5) out.push(`각인 5개 중 ${c.engravings.length}개만 읽었습니다.`);
  return out;
}
