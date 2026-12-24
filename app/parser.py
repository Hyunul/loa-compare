"""로스트아크 오픈 API V11 응답 → 화면과 계산 엔진이 쓰는 한 가지 모양으로 변환.

V11에서 /cards, /gems 가 사라지고 보석은 combat-skills 안(DamageGem/HasteGem)으로 옮겨졌다.
재련 단계·연마 효과·마력 주입은 별도 필드가 부족해 Tooltip 문구에서 읽는다.
"""
from __future__ import annotations

import json
import re
from typing import Any, Iterator

SUPPORT_ONLY = {"절실한 구원", "축복의 오라", "만개", "해방자"}
KIND = [("투구", "투구"), ("견갑", "견갑"), ("어깨", "견갑"), ("상의", "상의"), ("하의", "하의"), ("장갑", "장갑"),
        ("완갑", "완갑"), ("허리띠", "허리띠"), ("성물", "성물"), ("인장", "인장"), ("목걸이", "목걸이"),
        ("귀걸이", "귀걸이"), ("반지", "반지"), ("팔찌", "팔찌"), ("무기", "무기")]
REFINE = {"무기", "완갑", "투구", "견갑", "상의", "하의", "장갑"}
NUM = r"([\d,]+(?:\.\d+)?)"
# 마력 주입 옵션의 등급은 문구에 없고 수치의 글자색으로만 온다
RANK = {"FE9600": "최상급", "CE43FC": "상급", "00B5FF": "중급", "91FE02": "하급", "FFFFFF": "최하급"}
COLORED = re.compile(r"<font color=\W{0,2}#([0-9a-f]{6})\W{0,2}>(\+[\d,.]+%?)</font>", re.I)


def _num(s: Any) -> float:
    m = re.search(r"-?[\d,]+(?:\.\d+)?", str(s or ""))
    return float(m.group().replace(",", "")) if m else 0.0


def clean(s: str) -> str:
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    return re.sub(r"[ \t\xa0]+", " ", re.sub(r"<[^>]+>", "", s)).strip()


def _texts(node: Any) -> Iterator[str]:
    if isinstance(node, dict):
        for v in node.values():
            yield from _texts(v)
    elif isinstance(node, list):
        for v in node:
            yield from _texts(v)
    elif isinstance(node, str) and (t := clean(node)):
        yield t


def tooltip_lines(tooltip: str | None) -> list[str]:
    """Tooltip(JSON 문자열)의 모든 문구를 줄 단위로 편다."""
    if not tooltip:
        return []
    try:
        node = json.loads(tooltip)
    except ValueError:
        node = tooltip
    return [ln.strip() for t in _texts(node) for ln in t.split("\n") if ln.strip()]


def _effect(line: str) -> dict | None:
    m = re.fullmatch(rf"([가-힣][가-힣 /]*?) \+{NUM}(%?)", line)
    return {"k": m[1], "v": float(m[2].replace(",", "")), "pct": bool(m[3])} if m else None


def parse_gear(item: dict) -> dict | None:
    # 태그를 지우기 전에 수치의 글자색을 "+0.80% #FE9600"처럼 줄 끝에 남긴다
    lines = tooltip_lines(COLORED.sub(r"\2 #\1", item.get("Tooltip") or ""))
    text = "\n".join(lines)
    lv = re.search(r"아이템 레벨 (\d+)", text)
    if not lv:
        return None  # 아바타·보주·나침반 등
    kind_src = f"{item.get('Type') or ''} {item.get('Name') or ''}"
    kind = next((k for key, k in KIND if key in kind_src), None)
    if kind is None:
        head = " ".join(lines[:4])
        kind = next((k for key, k in KIND if key in head), "무기")
    # 구간: [재련] / [연마] / [마력 주입] 머리글이 나오면 그 뒤 줄이 해당 구간에 속한다
    section, hone, infuse, amp, refine, phase, honing, base = "base", [], [], 0.0, None, None, 0, 0.0
    weapon = main = bonus = 0.0
    for ln in lines:
        if m := re.match(r"\[(재련|연마|마력 주입)\](?: 위상)? ?(\d+)단계", ln):
            section, n = m[1], int(m[2])
            if section == "재련":
                refine = n
            elif section == "연마":
                honing = n
            else:
                phase = n
            continue
        if ln == "위상 기본 효과":
            section = "위상"
            continue
        if ln == "마력 주입 효과":
            section = "마력 주입"
            continue
        ln, _, color = ln.partition(" #")
        e = _effect(ln)
        if not e:
            continue
        if section == "base":
            if e["k"] == "무기 공격력" and not e["pct"]:
                weapon = e["v"]
            elif e["k"] in ("힘", "민첩", "지능") and not e["pct"]:
                main = max(main, e["v"])
            elif e["k"] == "장비 기본 효과":  # 에스더 무기
                bonus = e["v"]
        elif section == "재련" and e["k"] == "공격 증폭력":
            amp = e["v"]
        elif section == "연마":
            hone.append(e)
        elif section == "위상" and e["k"] == "기본 공격력":
            base = e["v"]
        elif section == "마력 주입":
            infuse.append({**e, "rank": RANK.get(color.upper())})
    if refine is None and kind in REFINE:
        refine = int(item.get("EnhanceLevel") or 0)
    return {"slot": kind, "name": item.get("Name") or "", "grade": item.get("Grade") or "", "icon": item.get("Icon") or "",
            "itemLevel": int(lv[1]), "refine": refine, "amp": amp, "honing": honing, "weaponAtk": weapon,
            "mainStat": main, "bonus": bonus, "hone_lines": hone,
            "infusion": {"phase": phase, "base": base, "lines": infuse} if phase else None}


def _gear(equipment: list[dict] | None) -> list[dict]:
    out, seen = [], {}
    for it in equipment or []:
        g = parse_gear(it)
        if not g:
            continue
        if g["slot"] in ("귀걸이", "반지"):
            seen[g["slot"]] = seen.get(g["slot"], 0) + 1
            g["slot"] += str(seen[g["slot"]])
        out.append(g)
    return out


def _avatar_pct(avatars: list[dict] | None) -> float:
    """겉옷(덧입기)에 가려진 아바타는 능력치가 적용되지 않는다."""
    best: dict[str, float] = {}
    for a in avatars or []:
        text = "\n".join(tooltip_lines(a.get("Tooltip")))
        if "적용되지 않는 상태" in text:
            continue
        m = re.search(rf"(?:힘|민첩|지능) \+{NUM}%", text)
        if m:
            t = a.get("Type") or a.get("Name") or ""
            best[t] = max(best.get(t, 0), _num(m[1]))
    return round(sum(best.values()), 2)


def _gems(skills: list[dict] | None) -> list[dict]:
    out = []
    for s in skills or []:
        for key, kind in (("DamageGem", "피해"), ("HasteGem", "가속")):
            gem = s.get(key)
            if not gem:
                continue
            level = int(_num(gem.get("Level")) or _num(clean(gem.get("Name") or "")))
            if 1 <= level <= 12:
                out.append({"skill": s.get("Name") or "", "kind": kind, "level": level, "icon": gem.get("Icon") or ""})
    return out


def _engravings(node: dict | None) -> list[dict]:
    out = []
    for e in (node or {}).get("Effects") or []:
        out.append({"name": e.get("Name") or "", "grade": e.get("Grade") or "",
                    "books": min(4, int(e.get("Level") or 0)), "slot": min(7, int(e.get("EnhanceLevel") or 0)),
                    "desc": clean(e.get("Description") or "")})
    return out


def _grid(node: dict | None) -> dict:
    node = node or {}
    cores = [{"name": re.sub(r"^.*코어 ?: ?", "", clean(s.get("Name") or "")), "kind": clean(s.get("Name") or "").split(" 코어")[0],
              "grade": s.get("Grade") or "", "point": int(s.get("Point") or 0), "icon": s.get("Icon") or ""}
             for s in node.get("Slots") or []]
    effects = {(e.get("Name") or "").strip(): int(e.get("Level") or 0) for e in node.get("Effects") or []}
    return {"cores": cores, "effects": effects}


def parse(raw: dict) -> dict:
    p = raw.get("ArmoryProfile") or {}
    stats = {"치명": 0, "특화": 0, "신속": 0, "기량": 0}
    attack = base_attack = hp = 0.0
    for s in p.get("Stats") or []:
        t, v = s.get("Type"), _num(s.get("Value"))
        if t in stats:
            stats[t] = int(v)
        elif t in ("최대 생명력", "공격력"):
            if t == "공격력":
                attack = v
                tip = " ".join(clean(x) for x in s.get("Tooltip") or [])
                m = re.search(rf"기본 공격력은 {NUM}", tip)
                base_attack = _num(m[1]) if m else v
            else:
                hp = v
    title = clean((raw.get("ArkPassive") or {}).get("Title") or "")
    return {
        "name": p.get("CharacterName") or "", "server": p.get("ServerName") or "", "cls": p.get("CharacterClassName") or "",
        "title": title, "role": "support" if title in SUPPORT_ONLY else "dealer",
        "guild": p.get("GuildName") or "", "charLevel": p.get("CharacterLevel") or 0, "expedition": p.get("ExpeditionLevel") or 0,
        "itemLevel": _num(p.get("ItemAvgLevel")), "combatPower": _num(p.get("CombatPower")),
        "image": p.get("CharacterImage") or "", "attack": attack, "baseAttack": base_attack, "hp": hp, "stats": stats,
        "avatarPct": _avatar_pct(raw.get("ArmoryAvatars")), "gear": _gear(raw.get("ArmoryEquipment")),
        "gems": _gems(raw.get("ArmorySkills")), "engravings": _engravings(raw.get("ArmoryEngraving")), "grid": _grid(raw.get("ArkGrid")),
    }


def problems(c: dict) -> list[str]:
    """시뮬레이션에 필요한데 읽지 못한 항목. 게임 패치로 문구가 바뀌면 여기서 드러난다."""
    out = []
    if not c["combatPower"]:
        out.append("전투력 값이 비어 있습니다.")
    if len(c["gear"]) != 16:
        out.append(f"장비 16부위 중 {len(c['gear'])}부위만 읽었습니다.")
    if missing := [g["slot"] for g in c["gear"] if not (g["weaponAtk"] or g["mainStat"])]:
        out.append("기본 효과를 읽지 못한 부위: " + ", ".join(missing))
    if missing := [g["slot"] for g in c["gear"] if g["refine"] and not g["amp"]]:
        out.append("공격 증폭력을 읽지 못한 부위: " + ", ".join(missing))
    if len(c["gems"]) < 11:
        out.append(f"보석 11개 중 {len(c['gems'])}개만 읽었습니다.")
    if len(c["engravings"]) != 5:
        out.append(f"각인 5개 중 {len(c['engravings'])}개만 읽었습니다.")
    return out
