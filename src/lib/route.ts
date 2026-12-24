/* 화면 주소: /lookup/이름, /simulate/이름, /compare/이름/이름. 이름은 생략할 수 있고 /는 시뮬레이터다 */
import { readName } from './name.ts';

export const VIEWS = { lookup: '조회', compare: '대조', simulate: '시뮬레이터' } as const;
export type View = keyof typeof VIEWS;
export interface Route { view: View; names: string[] }

/** 없는 주소면 null */
export function parsePath(path: string): Route | null {
  const [view = 'simulate', ...rest] = path.split('/').filter(Boolean);
  if (!Object.hasOwn(VIEWS, view) || rest.length > (view === 'compare' ? 2 : 1)) return null;
  const names = rest.map(readName);
  return names.every(n => n !== null) ? { view: view as View, names } : null;
}

export const hrefOf = (view: View, a?: string, b?: string) =>
  '/' + [view, ...(a ? [a, ...(view === 'compare' && b ? [b] : [])] : [])].map(encodeURIComponent).join('/');

export const titleOf = ({ view, names }: Route) => names.length ? `${names.join(' · ')} ${VIEWS[view]} - 로아 저울` : '로아 저울';
