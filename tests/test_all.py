import json
import sqlite3
import subprocess
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from app.client import ApiError, LostArk
from app.parser import parse, parse_gear, problems

ROOT = Path(__file__).resolve().parent.parent
RAW = json.loads((ROOT / "data/demo_raw.json").read_text("utf-8"))


def box(head, body):
    return {"type": "ItemPartBox", "value": {"Element_000": f"<FONT COLOR='#A9D0F5'>{head}</FONT>", "Element_001": body}}


def test_seal_tooltip_as_seen_in_game():
    """전투정보실에서 확인한 고대 인장 툴팁의 문구·순서."""
    tip = {"Element_000": {"type": "NameTagBox", "value": "<P ALIGN='CENTER'>운명의 인장</P>"},
           "Element_001": {"type": "ItemTitle", "value": {"leftStr0": "고대", "leftStr2": "아이템 레벨 1815 (티어 4)", "qualityValue": -1}},
           "Element_002": box("기본 효과", "무기 공격력 +133665"),
           "Element_003": {"type": "ItemPartBox", "value": {"Element_000": "[마력 주입] 위상 11단계<BR>위상 기본 효과", "Element_001": "기본 공격력 +2.33%",
                                                             "Element_002": "마력 주입 효과", "Element_003": "스킬 위력 +2.77%<BR>스킬 위력 +2.77%<BR>스킬 피해 +2.77%"}},
           "Element_004": box("[연마] 3단계", "기본 공격력 +600<BR>기본 공격력 +600<BR>기본 공격력 +600")}
    g = parse_gear({"Type": "인장", "Name": "운명의 인장", "Grade": "고대", "Tooltip": json.dumps(tip)})
    assert (g["slot"], g["itemLevel"], g["weaponAtk"], g["honing"]) == ("인장", 1815, 133665, 3)
    assert g["infusion"]["phase"] == 11 and g["infusion"]["base"] == 2.33
    assert [e["v"] for e in g["infusion"]["lines"]] == [2.77] * 3
    assert len(g["hone_lines"]) == 3


def test_infusion_rank_is_read_from_font_color():
    """실제 API 응답의 표기. 등급은 글자가 아니라 수치의 글자색으로만 온다."""
    dot = "<img src='emoticon_sign_greenDot' width='0' height='0' vspace='-3'></img>"
    colors = ["#FE9600", "#CE43FC", "#00B5FF", "#91FE02", "#FFFFFF", "#123456"]
    tip = {"Element_000": {"type": "ItemTitle", "value": {"leftStr2": "아이템 레벨 1790 (티어 4)"}},
           "Element_001": {"type": "ItemPartBox", "value": {
               "Element_000": "<FONT SIZE='14'><FONT COLOR='#d4ff88'>[마력 주입]</font> <FONT COLOR='#FFFFFF'>위상</FONT> <FONT COLOR='#FFD200'>5단계</font></font><br><FONT COLOR='#A9D0F5'>위상 기본 효과</font>",
               "Element_001": f"{dot}기본 공격력 +0.93%"}},
           "Element_002": {"type": "ItemPartBox", "value": {
               "Element_000": "<FONT COLOR='#A9D0F5'>마력 주입 효과</font>",
               "Element_001": "<br>".join(f"{dot}힘 / 민첩 / 지능 <FONT COLOR='{c}'>+1,232</FONT>" for c in colors)}}}
    inf = parse_gear({"Type": "인장", "Name": "인장", "Grade": "고대", "Tooltip": json.dumps(tip)})["infusion"]
    assert (inf["phase"], inf["base"]) == (5, 0.93)
    assert [e["rank"] for e in inf["lines"]] == ["최상급", "상급", "중급", "하급", "최하급", None]
    assert all((e["k"], e["v"], e["pct"]) == ("힘 / 민첩 / 지능", 1232, False) for e in inf["lines"])


@pytest.mark.parametrize("raw", RAW)
def test_demo_parses_completely(raw):
    c = parse(raw)
    assert problems(c) == [] and len(c["gear"]) == 16 and len({g["slot"] for g in c["gear"]}) == 16


def test_broken_response_is_reported_not_raised():
    c = parse({"ArmoryProfile": {"CharacterName": "가나"}, "ArmoryEquipment": None, "ArkGrid": None})
    assert problems(c)


def test_server_demo_mode():
    with TestClient(main.app) as t:
        assert t.get("/api/status").json()["demo"] is True
        r = t.get("/api/character/별빛수선공")
        assert r.status_code == 200 and r.json()["combatPower"] > 0
        assert t.get("/api/character/없는이름").status_code == 404
        assert t.get("/api/character/%3Cscript%3E").status_code == 400
        assert "script-src 'self'" in t.get("/").headers["content-security-policy"]


def test_snapshot_keeps_no_name_or_server(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DB", tmp_path / "s.db")
    monkeypatch.setattr(main, "SAVE", True)
    c = {**parse(RAW[0]), "name": "비밀이름", "server": "비밀서버"}
    with TestClient(main.app):
        main._save(c)
    with sqlite3.connect(main.DB) as db:
        (row,) = db.execute("select * from snap").fetchall()
    assert row[2] == c["combatPower"] and "비밀" not in str(row)


async def _calls(handler, fn, **kw):
    api = LostArk("t", transport=httpx.MockTransport(handler), **kw)
    try:
        return await fn(api)
    finally:
        await api.close()


@pytest.mark.anyio
async def test_cache_and_name_escaping():
    seen = []

    def h(req):
        seen.append(req.url.raw_path.decode())
        return httpx.Response(200, json=RAW[0])

    async def fn(api):
        await api.character("가/나")
        await api.character("가/나")
    await _calls(h, fn)
    assert len(seen) == 1 and "%2F" in seen[0]


@pytest.mark.anyio
@pytest.mark.parametrize("status,expected", [(401, 500), (429, 429), (503, 503), (404, 404)])
async def test_api_errors(status, expected):
    async def fn(api):
        with pytest.raises(ApiError) as e:
            await api.character("가나")
        assert e.value.status == expected and "bearer" not in e.value.message
    await _calls(lambda r: httpx.Response(status), fn)


@pytest.mark.anyio
async def test_own_rate_limit():
    async def fn(api):
        await api.character("가나")
        with pytest.raises(ApiError) as e:
            await api.character("다라")
        assert e.value.status == 429
    await _calls(lambda r: httpx.Response(200, json=RAW[0]), fn, per_minute=1)


@pytest.mark.anyio
async def test_market_prices_are_read_by_page_and_cached():
    """실제 거래소 응답의 모양: 10개씩 나뉘고, 매물이 없으면 최저가가 0이다."""
    gems = [(f"{n}레벨 {'광휘' if n < 11 else '성휘'}의 보석", n * 100) for n in range(1, 13)]
    books = [("유물 원한 각인서", 128999), ("유물 예리한 둔기 각인서", 148993), ("유물 돌격대장 각인서", 0)]
    seen = []

    def h(req):
        body = json.loads(req.content)
        seen.append((req.method, req.url.path, body["CategoryCode"], body["PageNo"]))
        rows, at = (gems if body["CategoryCode"] == 210000 else books), (body["PageNo"] - 1) * 10
        return httpx.Response(200, json={"PageNo": body["PageNo"], "PageSize": 10, "TotalCount": len(rows),
                                         "Items": [{"Name": n, "CurrentMinPrice": v} for n, v in rows[at:at + 10]]})

    async def fn(api):
        first = await api.prices()
        assert await api.prices() is first
        return first
    p = await _calls(h, fn)
    assert seen == [("POST", "/markets/items", 210000, 1), ("POST", "/markets/items", 210000, 2), ("POST", "/markets/items", 40000, 1)]
    assert p["gems"] == {n: n * 100 for n in range(1, 13)}
    assert p["books"] == {"원한": 128999, "예리한 둔기": 148993} and p["at"] > 0


@pytest.mark.anyio
async def test_market_error_is_reported():
    async def fn(api):
        with pytest.raises(ApiError) as e:
            await api.prices()
        assert e.value.status == 503
    await _calls(lambda r: httpx.Response(503), fn)


def test_prices_are_not_invented_in_demo_mode():
    with TestClient(main.app) as t:
        assert t.get("/api/prices").status_code == 404


@pytest.fixture
def anyio_backend():
    return "asyncio"


def test_engine():
    subprocess.run(["node", str(ROOT / "tests/engine.test.js")], check=True, input=json.dumps([parse(r) for r in RAW]), text=True)


def test_shipped_coefficients_match_the_fit():
    """engine.js의 계수가 2부 표본 회귀 결과와 같은지 확인한다."""
    import re
    import sys
    sys.path.insert(0, str(ROOT / "tools"))
    from fit import result
    js = (ROOT / "static/engine.js").read_text("utf-8")
    coef = {k: float(v) for k, v in re.findall(r"(\w+): \[([\d.]+), [\d.]+\]", js.split("const COEF")[1].split(";")[0])}
    assert abs(coef["sp"] - result["coef"]["sp"]) < .01 and abs(coef["gem"] - result["coef"]["gem"]) < .01
    assert abs(coef["esther"] - result["coef"]["esther"]) < .002 and result["max"] < 4
