"""오픈 API 호출: 분당 100회 한도를 지키고, 같은 캐릭터는 캐시로 답한다."""
from __future__ import annotations

import asyncio
import json
import re
import time
from collections import OrderedDict, deque
from urllib.parse import quote

import httpx

BASE = "https://developer-lostark.game.onstove.com"
FILTERS = "profiles+equipment+avatars+combat-skills+engravings+arkpassive+arkgrid"
GEMS, BOOKS = 210000, 40000   # 거래소 분류 코드 (GET /markets/options)
PRICE_TTL = 600


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


class LostArk:
    def __init__(self, token: str, per_minute: int = 90, ttl: int = 180, max_items: int = 2000,
                 transport: httpx.AsyncBaseTransport | None = None):
        self._http = httpx.AsyncClient(base_url=BASE, timeout=10, transport=transport, follow_redirects=False,
                                       headers={"authorization": f"bearer {token}", "accept": "application/json"})
        self._limit, self._ttl, self._max = per_minute, ttl, max_items
        self._calls: deque[float] = deque()
        self._cache: OrderedDict[str, tuple[float, object]] = OrderedDict()
        self._locks: dict[str, asyncio.Lock] = {}
        self._blocked_until = 0.0
        self._prices: tuple[float, dict] | None = None

    async def close(self) -> None:
        await self._http.aclose()

    def _take(self) -> None:
        now = time.monotonic()
        while self._calls and now - self._calls[0] > 60:
            self._calls.popleft()
        if now < self._blocked_until or len(self._calls) >= self._limit:
            raise ApiError(429, "지금 조회가 몰려 있습니다. 1분 뒤에 다시 시도해 주세요.")
        self._calls.append(now)

    async def _get(self, path: str, body: dict | None = None) -> object:
        """body가 있으면 POST로 보낸다(거래소 검색). 캐시는 경로와 본문을 합쳐 구분한다."""
        key = path if body is None else path + json.dumps(body, ensure_ascii=False)
        hit = self._cache.get(key)
        if hit and time.monotonic() - hit[0] < self._ttl:
            return hit[1]
        lock = self._locks.setdefault(key, asyncio.Lock())
        try:
            async with lock:  # 같은 캐릭터 동시 조회는 한 번만 나간다
                hit = self._cache.get(key)
                if hit and time.monotonic() - hit[0] < self._ttl:
                    return hit[1]
                self._take()
                try:
                    r = await (self._http.get(path) if body is None else self._http.post(path, json=body))
                except httpx.HTTPError:
                    raise ApiError(502, "로스트아크 서버에 연결하지 못했습니다.") from None
                if r.status_code == 429:
                    self._blocked_until = time.monotonic() + 60
                    raise ApiError(429, "로스트아크 API 한도에 걸렸습니다. 1분 뒤에 다시 시도해 주세요.")
                if r.status_code in (401, 403):
                    raise ApiError(500, "서버의 API 키가 올바르지 않습니다. LOSTARK_JWT를 확인해 주세요.")
                if r.status_code == 503:
                    raise ApiError(503, "로스트아크가 점검 중입니다.")
                if r.status_code == 404:
                    data = None
                elif r.status_code != 200:
                    raise ApiError(502, f"로스트아크 API가 오류를 돌려줬습니다({r.status_code}).")
                else:
                    try:
                        data = r.json()
                    except ValueError:
                        raise ApiError(502, "로스트아크 API 응답을 읽지 못했습니다.") from None
                self._cache[key] = (time.monotonic(), data)
                self._cache.move_to_end(key)
                while len(self._cache) > self._max:
                    self._cache.popitem(last=False)
                return data
        finally:
            if not lock.locked():
                self._locks.pop(key, None)

    async def character(self, name: str) -> dict:
        data = await self._get(f"/armories/characters/{quote(name, safe='')}?filters={FILTERS}")
        if not isinstance(data, dict) or not data.get("ArmoryProfile"):
            raise ApiError(404, "캐릭터를 찾지 못했습니다. 이름을 확인해 주세요.")
        return data

    async def siblings(self, name: str) -> list[dict]:
        data = await self._get(f"/characters/{quote(name, safe='')}/siblings")
        return data if isinstance(data, list) else []

    async def _market(self, code: int, **filters: str) -> dict[str, int]:
        """거래소 한 분류의 품목 이름 → 현재 최저가. 매물이 없는 품목은 뺀다."""
        out: dict[str, int] = {}
        for page in range(1, 21):
            data = await self._get("/markets/items", {"CategoryCode": code, "PageNo": page, "Sort": "GRADE", "SortCondition": "ASC", **filters})
            data = data if isinstance(data, dict) else {}
            items = data.get("Items") or []
            for i in items:
                if price := i.get("CurrentMinPrice"):
                    out[i["Name"]] = min(price, out.get(i["Name"], price))
            if not items or page * (data.get("PageSize") or 10) >= (data.get("TotalCount") or 0):
                break
        return out

    async def prices(self) -> dict:
        """스펙업 비용 계산에 쓰는 시세. 보석은 레벨, 유물 각인서는 각인 이름으로 찾는다."""
        if self._prices and time.monotonic() - self._prices[0] < PRICE_TTL:
            return self._prices[1]
        gems, books = await self._market(GEMS), await self._market(BOOKS, ItemGrade="유물")
        out = {"at": int(time.time()),
               "gems": {int(m[1]): v for n, v in gems.items() if (m := re.match(r"(\d+)레벨 .*보석$", n))},
               "books": {m[1]: v for n, v in books.items() if (m := re.fullmatch(r"유물 (.+) 각인서", n))}}
        self._prices = (time.monotonic(), out)
        return out
