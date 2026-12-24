/** 주소에서 온 캐릭터 이름을 풀고 검사한다. 이름이 될 수 없으면 null */
export function readName(s: string): string | null {
  try { s = decodeURIComponent(s).trim(); } catch { return null; }
  return /^[가-힣A-Za-z0-9]{2,12}$/.test(s) ? s : null;
}
