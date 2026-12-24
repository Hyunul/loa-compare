/** 옵션 한 줄. pct면 %, 아니면 고정 수치. rank는 마력 주입·연마 옵션의 등급 */
export interface Line { k: string; v: number; pct: boolean; rank?: string | null }
export interface Infusion { phase: number; base: number; lines: Line[] }
export interface Gear {
  slot: string; name: string; grade: string; icon: string; itemLevel: number;
  refine: number | null; amp: number; honing: number; weaponAtk: number; mainStat: number; bonus: number;
  hone_lines: Line[]; infusion: Infusion | null;
}
export interface Gem { skill: string; kind: string; level: number; icon: string }
export interface Engraving { name: string; grade: string; books: number; slot: number; desc: string }
export interface Core { name: string; kind: string; grade: string; point: number; icon: string }
export interface Grid { cores: Core[]; effects: Record<string, number> }

export interface Parsed {
  name: string; server: string; cls: string; title: string; role: 'support' | 'dealer'; guild: string;
  charLevel: number; expedition: number; itemLevel: number; combatPower: number; image: string;
  attack: number; baseAttack: number; hp: number; stats: Record<string, number>; avatarPct: number;
  gear: Gear[]; gems: Gem[]; engravings: Engraving[]; grid: Grid;
}
/** /api/character 응답 */
export interface Character extends Parsed { problems: string[] }
/** /api/siblings 응답의 한 줄 */
export interface Sibling { name: string; server: string; cls: string; itemLevel: number }
/** /api/prices 응답. 보석은 레벨, 유물 각인서는 각인 이름 → 최저가 */
export interface Prices { at: number; gems: Record<number, number>; books: Record<string, number> }
