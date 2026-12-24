import { api, checkName, DEMO, reply } from '@/lib/api.ts';
import { ApiError } from '@/lib/lostark.ts';
import { parse, problems } from '@/lib/parser.ts';
import type { Character } from '@/lib/types.ts';

export const GET = (_: Request, { params }: { params: Promise<{ name: string }> }) => reply(180, async (): Promise<Character> => {
  const name = checkName((await params).name), raw = api ? await api.character(name) : DEMO.get(name);
  if (!raw) throw new ApiError(404, '지금은 예시 모드입니다. 실제 캐릭터를 조회하려면 서버에 API 키를 넣어 주세요.');
  const c = parse(raw);
  return { ...c, problems: problems(c) };
});
