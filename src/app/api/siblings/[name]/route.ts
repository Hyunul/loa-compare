import { api, checkName, reply } from '@/lib/api.ts';
import { num } from '@/lib/parser.ts';
import type { Sibling } from '@/lib/types.ts';

export const GET = (_: Request, { params }: { params: Promise<{ name: string }> }) => reply(180, async (): Promise<Sibling[]> => {
  const name = checkName((await params).name), rows = api ? await api.siblings(name) : [];
  return rows.map(s => ({ name: s.CharacterName || '', server: s.ServerName || '', cls: s.CharacterClassName || '', itemLevel: num(s.ItemAvgLevel) }))
    .sort((a, b) => b.itemLevel - a.itemLevel);
});
