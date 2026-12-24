import { api, reply } from '@/lib/api.ts';
import { ApiError } from '@/lib/lostark.ts';

export const dynamic = 'force-dynamic';

export const GET = () => reply(600, () => {
  if (!api) throw new ApiError(404, '예시 모드에서는 거래소 시세를 조회하지 않습니다.');
  return api.prices();
});
