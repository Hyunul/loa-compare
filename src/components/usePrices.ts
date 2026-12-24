import { useCallback, useRef, useState } from 'react';
import type { Prices } from '@/lib/types.ts';

const FAILED = '거래소 시세를 불러오지 못했습니다.';
const FRESH = 600_000, RETRY = 60_000;

export interface PriceState { prices: Prices | null; message: string; refresh: () => void }

/** 거래소 시세. refresh는 10분이 지났을 때만(실패했으면 1분 뒤) 다시 받는다 */
export function usePrices(): PriceState {
  const [prices, setPrices] = useState<Prices | null>(null), [message, setMessage] = useState('거래소 시세를 불러오는 중입니다.');
  const next = useRef(0);
  const refresh = useCallback(async () => {
    if (Date.now() < next.current) return;
    next.current = Infinity;   // 받는 동안 또 부르지 않는다
    let wait = RETRY;
    try {
      const r = await fetch('/api/prices'), j = await r.json();
      if (r.ok) setPrices(j); else setMessage(j.detail || FAILED);
      if (r.ok || r.status === 404) wait = FRESH;
    } catch { setMessage(FAILED); }
    next.current = Date.now() + wait;
  }, []);
  return { prices, message, refresh };
}
