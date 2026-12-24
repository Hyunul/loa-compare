import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import App from '@/components/App.tsx';
import './globals.css';

export const metadata: Metadata = {
  title: '로아 저울',
  description: '로스트아크 2부 캐릭터의 장비, 각인, 보석, 아크 그리드를 조회하고 두 캐릭터를 비교하며, 성장 요소를 바꿨을 때의 전투력을 예상합니다.',
};

/* 화면 전체를 레이아웃의 App이 그린다. 주소가 바뀌어도 불러온 캐릭터와 시뮬레이터에서 바꾼 값이 남는다 */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500;700&display=swap" />
      </head>
      <body><App />{children}</body>
    </html>
  );
}
