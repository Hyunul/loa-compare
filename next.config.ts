import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV === 'development';

// 화면을 정적으로 캐시하므로 요청마다 바뀌는 nonce를 쓸 수 없다. 그래서 Next.js의 인라인 스크립트를 허용한다
const csp = ["default-src 'none'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`, `connect-src 'self'${dev ? ' ws:' : ''}`, "img-src 'self'",
  `style-src 'self' https://fonts.googleapis.com${dev ? " 'unsafe-inline'" : ''}`, 'font-src https://fonts.gstatic.com', "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');

export default {
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'no-referrer' },
  ] }],
} satisfies NextConfig;
