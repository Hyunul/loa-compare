// 가상의 캐릭터를 오픈 API V11 응답 모양으로 만든다 (실존 캐릭터 아님). 실행: node tools/make_demo.js
const fs = require('fs'), path = require('path'), E = require('../static/engine.js');
const PART = { 무기: '무기', 완갑: '완갑', 투구: '투구', 견갑: '견갑', 상의: '상의', 하의: '하의', 장갑: '장갑', 허리띠: '허리띠', 성물: '성물', 인장: '인장', 목걸이: '목걸이', 귀걸이1: '귀걸이', 귀걸이2: '귀걸이', 반지1: '반지', 반지2: '반지', 팔찌: '팔찌' };
const AT1790 = { 무기: 123420, 완갑: 121024, 성물: 118627, 인장: 116231, 투구: 171750, 견갑: 183733, 상의: 137799, 하의: 149782, 장갑: 205701, 허리띠: 149782, 목걸이: 195715, 귀걸이1: 169753, 귀걸이2: 169753, 반지1: 139796, 반지2: 139796, 팔찌: 183733 };
const box = (h, b) => ({ type: 'ItemPartBox', value: { Element_000: `<FONT COLOR='#A9D0F5'>${h}</FONT>`, Element_001: b } });
const tip = els => JSON.stringify(Object.fromEntries(els.map((e, i) => [`Element_${String(i).padStart(3, '0')}`, e])));
const line = l => `${l.k} +${l.pct ? l.v.toFixed(2) + '%' : l.v}`;
const RANK_COLOR = ['#FE9600', '#CE43FC', '#00B5FF', '#91FE02', '#FFFFFF'];   // 최상급 → 최하급. 실제 응답처럼 수치에만 색을 입힌다

function gear(slot, o) {
  const il = o.il[slot] ?? o.il.def, weaponSlot = E.WEAPON_SLOTS.includes(slot), grade = o.esther && slot === '무기' ? '에스더' : il >= 1800 ? '고대' : '유물';
  let c = { gear: [{ slot, grade, itemLevel: 1790, weaponAtk: weaponSlot ? AT1790[slot] : 0, mainStat: weaponSlot ? 0 : AT1790[slot], hone_lines: [] }] };
  if (il !== 1790) c = E.edit.itemLevel(c, slot, il);
  const g = c.gear[0], els = [{ type: 'NameTagBox', value: `<P ALIGN='CENTER'><FONT COLOR='#E3C7A1'>운명의 ${PART[slot]}</FONT></P>` },
    { type: 'ItemTitle', value: { leftStr0: `<FONT SIZE='12'>${grade} ${PART[slot]}</FONT>`, leftStr2: `<FONT SIZE='14'>아이템 레벨 ${il} (티어 4)</FONT>`, qualityValue: -1 } },
    box('기본 효과', weaponSlot ? `무기 공격력 +${g.weaponAtk}` : `물리 방어력 +6000<BR>힘 +${g.mainStat}<BR>민첩 +${g.mainStat}<BR>지능 +${g.mainStat}<BR>체력 +20000`)];
  const rf = o.refine[slot] ?? o.refine.def;
  if (grade === '에스더') els.push(box('추가 효과', '장비 기본 효과 +10.00%'));
  if (E.REFINE_SLOTS.includes(slot)) els.push(box(`[재련] ${rf}단계`, `공격 증폭력 +${Math.round(E.ampAt(slot, rf))}`));
  const ph = o.phase[slot] ?? o.phase.def;
  if (E.INFUSE_SLOTS.includes(slot) && ph) {
    const ls = o.lines.map(([k, r]) => ({ k, v: E.lineValue(slot, ph, k, r) ?? 4, pct: k.startsWith('스킬'), color: RANK_COLOR[E.RANKS.indexOf(r)] }));
    const infused = ls.map(l => line(l).replace(/\+.*/, v => `<FONT COLOR='${l.color}'>${v}</FONT>`)).join('<BR>');
    const base = E.phaseBase(slot, ph);
    els.push({ type: 'ItemPartBox', value: { Element_000: `[마력 주입] 위상 ${ph}단계<BR>${base ? '위상 기본 효과' : '마력 주입 효과'}`, Element_001: base ? `기본 공격력 +${base.toFixed(2)}%` : infused, ...(base ? { Element_002: '마력 주입 효과', Element_003: infused } : {}) } });
  }
  const hone = (il % 25) / 5;
  els.push(box(`[연마] ${hone}단계`, il >= 1800 ? Array.from({ length: hone }, (_, i) => line(i % 3 === 2 ? { k: '무기 공격력', v: .3, pct: true } : { k: '기본 공격력', v: weaponSlot ? 600 : 200 })).join('<BR>') : ''));
  return { Type: PART[slot], Name: `운명의 ${PART[slot]}`, Icon: '', Grade: grade, EnhanceLevel: rf, EnhanceTier: 0, EnchantLevel: hone, Tooltip: tip(els) };
}

const D = [
  { name: '저울질하는늑대', server: '실리안', cls: '브레이커', title: '권왕파천무', st: [1676, 1835, 77, 79], esther: false, il: { def: 1790, 무기: 1815, 완갑: 1815, 성물: 1815, 인장: 1815, 팔찌: 1815, 허리띠: 1815 }, refine: { def: 21, 무기: 24, 완갑: 17 }, phase: { def: 3, 인장: 9, 성물: 5, 목걸이: 5 },
    lines: [['스킬 피해', '최상급'], ['스킬 위력', '상급'], ['스킬 피해', '중급']], gems: [11, 11, 11, 10, 10, 10, 10, 10, 9, 9, 9], sk: ['비뢰격', '연의붕권', '파쇄의 강타', '용맹의 포효', '지진쇄', '회선격추', '낙영장'],
    eng: [['예리한 둔기', 4, 7], ['아드레날린', 4, 6], ['슈퍼 차지', 4, 0], ['저주받은 인형', 3, 0], ['원한', 4, 2]], cores: [['질서의 해', '충전된 충격', '유물', 18], ['질서의 달', '충격 충전', '유물', 17], ['질서의 별', '권왕십이식', '유물', 18], ['혼돈의 해', '안정적인 공격', '고대', 17], ['혼돈의 달', '불타는 일격', '고대', 18], ['혼돈의 별', '공격', '유물', 17]], fx: { '공격력': 46, '추가 피해': 50, '보스 피해': 24, '낙인력': 18 }, hid: 1.02, off: 0 },
  { name: '별빛수선공', server: '니나브', cls: '소울이터', title: '만월의 집행자', st: [1676, 1835, 77, 71], esther: true, il: { def: 1815, 무기: 1865, 상의: 1825 }, refine: { def: 25 }, phase: { def: 9, 인장: 11, 성물: 10 },
    lines: [['스킬 위력', '최상급'], ['스킬 위력', '상급'], ['스킬 피해', '상급']], gems: [12, 12, 12, 12, 12, 12, 12, 11, 11, 11, 11], sk: ['리퍼 사이드', '하베스트', '새드니스 바인더', '스피릿 캐치', '루나틱 엣지', '소울 드레인', '데스 오더'],
    eng: [['원한', 4, 7], ['아드레날린', 4, 7], ['저주받은 인형', 4, 1], ['예리한 둔기', 4, 0], ['돌격대장', 4, 0]], cores: [['질서의 해', '망자의 발걸음', '고대', 20], ['질서의 달', '소울 코어', '고대', 19], ['질서의 별', '빙의', '고대', 20], ['혼돈의 해', '현란한 공격', '고대', 20], ['혼돈의 달', '불타는 일격', '고대', 20], ['혼돈의 별', '공격', '고대', 19]], fx: { '공격력': 58, '추가 피해': 74, '보스 피해': 80 }, hid: 1.05, off: .03 },
  { name: '느긋한포탑', server: '루페온', cls: '블래스터', title: '화력 강화', st: [1476, 1835, 277, 79], esther: false, il: { def: 1785, 무기: 1790, 완갑: 1790 }, refine: { def: 19, 무기: 20, 완갑: 15 }, phase: { def: 1, 인장: 3 },
    lines: [['스킬 피해', '상급'], ['스킬 피해', '하급'], ['최대 마나', '최하급']], gems: [10, 10, 9, 9, 9, 9, 9, 9, 9, 8, 8], sk: ['포탑 소환', '에너지 필드', '공중 폭격', '플라즈마 스톰', '곡사포', '화염방사기', '전방 포격'],
    eng: [['원한', 4, 5], ['예리한 둔기', 4, 0], ['저주받은 인형', 3, 0], ['타격의 대가', 4, 0], ['아드레날린', 2, 0]], cores: [['질서의 해', '포격 강화', '유물', 17], ['질서의 달', '예열', '유물', 17], ['질서의 별', '과충전', '유물', 17], ['혼돈의 해', '현란한 공격', '유물', 17], ['혼돈의 달', '불타는 일격', '유물', 17], ['혼돈의 별', '무기', '유물', 14]], fx: { '공격력': 34, '추가 피해': 38, '보스 피해': 15 }, hid: 1.01, off: -.01 },
];

const raws = D.map(o => {
  const equip = E.SLOTS.map(s => gear(s, o));
  const all = equip.map((e, i) => ({ e, s: E.SLOTS[i] }));
  const gemOf = lv => ({ Name: `<P ALIGN='CENTER'>${lv}레벨 ${lv > 10 ? '성휘' : '광휘'}의 보석</P>`, Level: `Lv.${lv}`, Icon: '', Grade: lv > 10 ? '고대' : '유물', Tooltip: '' });
  const skills = o.sk.map((n, i) => ({ Name: n, Icon: '', Level: 14, Type: '일반', SkillType: 0, Tripods: [], DamageGem: o.gems[i] ? gemOf(o.gems[i]) : null, HasteGem: o.gems[7 + i] ? gemOf(o.gems[7 + i]) : null, Tooltip: '' }));
  const raw = { ArmoryProfile: { CharacterImage: '', ExpeditionLevel: 300, GuildName: '예시길드', ServerName: o.server, CharacterName: o.name, CharacterLevel: 70, CharacterClassName: o.cls, ItemAvgLevel: '', CombatPower: '',
    Stats: ['치명', '특화', '신속', '기량'].map((k, i) => ({ Type: k, Value: String(o.st[i]), Tooltip: [] })) },
    ArmoryEquipment: equip, ArmoryAvatars: [['무기 아바타', 2], ['머리 아바타', 2], ['상의 아바타', 2], ['하의 아바타', 2]].map(([t, v]) => ({ Type: t, Name: t, Icon: '', Grade: '전설', IsSet: false, IsInner: true, Tooltip: tip([box('기본 효과', `힘 +${v}.00%`)]) })),
    ArmorySkills: skills, ArmoryEngraving: { Effects: o.eng.map(([Name, Level, EnhanceLevel]) => ({ Name, Description: '', Grade: '유물', Level, EnhanceLevel })) },
    ArkPassive: { Title: o.title, Icon: '', Styles: [], Stats: [] }, ArkGrid: { Slots: o.cores.map(([k, n, Grade, Point], Index) => ({ Index, Icon: '', Name: `${k} 코어 : ${n}`, Point, Grade, Tooltip: '', Gems: [] })), Effects: Object.entries(o.fx).map(([Name, Level]) => ({ Name, Level, Tooltip: '' })) } };
  const { execFileSync } = require('child_process');
  const c = JSON.parse(execFileSync('python3', ['-c', 'import json,sys;from app.parser import parse;print(json.dumps(parse(json.load(sys.stdin))))'], { input: JSON.stringify(raw), cwd: path.join(__dirname, '..') }));
  const g = E.groups(c), ba = Math.round(E.baseAttack(g) * o.hid);
  const il = all.reduce((a, { e }) => a + +/아이템 레벨 (\d+)/.exec(e.Tooltip)[1], 0) / 16;
  raw.ArmoryProfile.CombatPower = Math.exp(require('./check_samples.js').C + E.lnIndex(g) + Math.log(o.hid) + o.off).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  raw.ArmoryProfile.ItemAvgLevel = il.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  raw.ArmoryProfile.Stats.push({ Type: '공격력', Value: String(Math.round(ba * 1.046)), Tooltip: ['적에게 주는 피해를 계산할 때 기준이 되는 값입니다.', `힘, 민첩, 지능과 무기 공격력을 기반으로 증가한 기본 공격력은 <font color='#99ff99'>${ba}</font> 입니다.`] }, { Type: '최대 생명력', Value: '700000', Tooltip: [] });
  console.log(o.name, raw.ArmoryProfile.ItemAvgLevel, raw.ArmoryProfile.CombatPower, ba);
  return raw;
});
fs.writeFileSync(path.join(__dirname, '../data/demo_raw.json'), JSON.stringify(raws));
