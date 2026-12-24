import { api, DEMO, reply } from '@/lib/api.ts';

export const dynamic = 'force-dynamic';

export const GET = () => reply(60, () => ({ demo: !api, names: api ? [] : [...DEMO.keys()] }));
