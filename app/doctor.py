"""실제 API 응답을 파서가 제대로 읽는지 점검한다.  사용: python -m app.doctor 캐릭터이름"""
import asyncio
import sys

from .client import ApiError, LostArk
from .main import TOKEN
from .parser import parse, problems


async def run(name: str) -> int:
    if not TOKEN:
        print("LOSTARK_JWT 환경 변수가 비어 있습니다.")
        return 2
    api = LostArk(TOKEN)
    try:
        c = parse(await api.character(name))
    except ApiError as e:
        print(f"조회 실패({e.status}): {e.message}")
        return 1
    finally:
        await api.close()
    print(f"{c['name']} · {c['cls']} · Lv.{c['itemLevel']} · 전투력 {c['combatPower']:,.2f} · 기본 공격력 {c['baseAttack']:,.0f}")
    for g in c["gear"]:
        inf = g["infusion"]
        lines = " / ".join(f"{e['k']} {e['v']}{'%' if e['pct'] else ''}" for e in (inf or {}).get("lines", []))
        print(f"  {g['slot']:<5} Lv.{g['itemLevel']} 재련 {g['refine']} 증폭 {g['amp']:.0f} 연마 {g['honing']}"
              + (f" 위상 {inf['phase']} [{lines}]" if inf else ""))
    print("  각인 ", ", ".join(f"{e['name']} 각인서{e['books']} 슬롯{e['slot']}" for e in c["engravings"]))
    print("  보석 ", ", ".join(f"{g['kind']}{g['level']}" for g in c["gems"]))
    print("  그리드", c["grid"]["effects"], [f"{k['name']} {k['point']}P" for k in c["grid"]["cores"]])
    bad = problems(c)
    print("\n".join("  ! " + b for b in bad) if bad else "  모든 항목을 읽었습니다.")
    return 1 if bad else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(asyncio.run(run(sys.argv[1])))
