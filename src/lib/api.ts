/* API 라우트가 함께 쓰는 것: 서버의 API 키, 예시 데이터, 응답과 캐시 헤더 */
import demoRaw from '../../data/demo_raw.json';
import { ApiError, LostArk } from './lostark.ts';
import { readName } from './name.ts';
import type { Raw } from './parser.ts';

const TOKEN = (process.env.LOSTARK_JWT || '').trim().replace(/^bearer /, '').trim();
/** 키가 없으면 null이고, 가상의 캐릭터로 동작하는 예시 모드가 된다 */
export const api = TOKEN ? new LostArk(TOKEN) : null;
export const DEMO = new Map((demoRaw as Raw[]).map(c => [c.ArmoryProfile.CharacterName as string, c]));

export function checkName(s: string): string {
  const name = readName(s);
  if (!name) throw new ApiError(400, '캐릭터 이름은 한글·영문·숫자 2~12자입니다.');
  return name;
}

/** 성공한 응답만 CDN에 seconds초 동안 캐시한다 */
export async function reply(seconds: number, f: () => unknown): Promise<Response> {
  try {
    return Response.json(await f(), { headers: { 'Cache-Control': `public, max-age=0, s-maxage=${seconds}` } });
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    return Response.json({ detail: e.message }, { status: e.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
