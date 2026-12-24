import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { parsePath, titleOf } from '@/lib/route.ts';

type Props = { params: Promise<{ path?: string[] }> };
const routeOf = async ({ params }: Props) => parsePath('/' + ((await params).path ?? []).join('/'));

export const dynamic = 'force-static';
export const generateStaticParams = () => [{ path: [] }];

export async function generateMetadata(props: Props): Promise<Metadata> {
  const route = await routeOf(props);
  return route ? { title: titleOf(route) } : {};
}

/* 주소를 검사하고 제목만 정한다. 화면은 레이아웃의 App이 주소를 보고 그린다 */
export default async function Page(props: Props) {
  if (!await routeOf(props)) notFound();
  return null;
}
