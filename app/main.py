from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .client import ApiError, LostArk
from .parser import _num, parse, problems

ROOT = Path(__file__).resolve().parent.parent
TOKEN = os.environ.get("LOSTARK_JWT", "").strip().removeprefix("bearer ").strip()
SAVE = os.environ.get("SAVE_SNAPSHOTS", "0") == "1"
DB = Path(os.environ.get("SNAPSHOT_DB", ROOT / "data" / "snapshots.db"))
NAME = re.compile(r"[가-힣A-Za-z0-9]{2,12}")
DEMO = {c["ArmoryProfile"]["CharacterName"]: c for c in json.loads((ROOT / "data" / "demo_raw.json").read_text("utf-8"))}


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.api = LostArk(TOKEN) if TOKEN else None
    if SAVE:
        with sqlite3.connect(DB) as db:
            db.execute("create table if not exists snap(who text, at int, cp real, body text, unique(who, cp))")
    yield
    if app.state.api:
        await app.state.api.close()


app = FastAPI(title="로아 저울", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def headers(request: Request, call_next):
    r = await call_next(request)
    r.headers["Content-Security-Policy"] = (
        "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' https://cdn-lostark.game.onstove.com "
        "https://img.lostark.co.kr; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
        "base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Referrer-Policy"] = "no-referrer"
    return r


@app.exception_handler(ApiError)
async def api_error(_: Request, e: ApiError):
    return JSONResponse({"detail": e.message}, e.status)


def _check(name: str) -> str:
    name = name.strip()
    if not NAME.fullmatch(name):
        raise HTTPException(400, "캐릭터 이름은 한글·영문·숫자 2~12자입니다.")
    return name


def _save(c: dict) -> None:
    """계수 보정용 기록. 이름·서버·길드·이미지는 남기지 않는다."""
    who = hashlib.blake2b(f"{c['server']}/{c['name']}".encode(), key=TOKEN[-32:].encode(), digest_size=8).hexdigest()
    body = {k: v for k, v in c.items() if k not in ("name", "server", "guild", "image")}
    with sqlite3.connect(DB) as db:
        db.execute("insert or ignore into snap values(?,?,?,?)", (who, int(time.time()), c["combatPower"], json.dumps(body, ensure_ascii=False)))


@app.get("/api/status")
async def status(request: Request):
    return {"demo": request.app.state.api is None, "names": list(DEMO) if request.app.state.api is None else []}


@app.get("/api/character/{name}")
async def character(name: str, request: Request):
    name, api = _check(name), request.app.state.api
    if api is None:
        if name not in DEMO:
            raise HTTPException(404, "지금은 예시 모드입니다. 실제 캐릭터를 조회하려면 서버에 API 키를 넣어 주세요.")
        raw = DEMO[name]
    else:
        raw = await api.character(name)
    c = parse(raw)
    c["problems"] = problems(c)
    if SAVE and api is not None and not c["problems"]:
        _save(c)
    return c


@app.get("/api/siblings/{name}")
async def siblings(name: str, request: Request):
    name, api = _check(name), request.app.state.api
    if api is None:
        return []
    rows = [{"name": s.get("CharacterName") or "", "server": s.get("ServerName") or "", "cls": s.get("CharacterClassName") or "",
             "itemLevel": _num(s.get("ItemAvgLevel"))} for s in await api.siblings(name)]
    return sorted(rows, key=lambda s: -s["itemLevel"])


@app.get("/api/prices")
async def prices(request: Request):
    api = request.app.state.api
    if api is None:
        raise HTTPException(404, "예시 모드에서는 거래소 시세를 조회하지 않습니다.")
    return await api.prices()


@app.get("/")
async def home():
    return FileResponse(ROOT / "static" / "index.html")


app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")
