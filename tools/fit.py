"""2부 표본만으로 전투력 계수를 추정하고, 하나씩 빼고 맞혀 오차를 잰다.  사용: python tools/fit.py  (numpy 필요)

표본: 2026-12-24 전투정보실의 공개 캐릭터 45명(이름 제외). 딜러만 쓴다.
"""
import csv
import re
import sys
from pathlib import Path

import numpy as np

GEM = {1: 8, 2: 12, 3: 16, 4: 20, 5: 24, 6: 28, 7: 32, 8: 36, 9: 40, 10: 44, 11: 48, 12: 50}
CORE = re.compile(r"(질해|질달|질별|혼해|혼달|혼별)([가-힣]{0,2}?)(고|유|전|영)(\d+)")
rows, skipped = [], []
for r in csv.DictReader((Path(__file__).parent.parent / "tests/samples.csv").open(encoding="utf-8")):
    f = {k: float(r[k]) for k in ("cp", "ba", "atk", "sp", "sd", "es")}
    core = CORE.findall(r["core"])
    if any(n == "낙인" for _, n, _, _ in core):
        continue  # 서포터
    eng, gems, fx = re.findall(r"(\d)(\d)", r["eng"]), [int(c, 16) for c in r["gem"]], [int(x) for x in r["fx"].split(".")]
    ratio = f["cp"] / f["ba"]
    if len(gems) != 11 or f["cp"] < 3000 or f["cp"] in (4746.76, 8452.73):
        skipped.append(f["cp"])  # 보석 누락, 저스펙 2명, 장비와 능력치 갱신 시점이 어긋난 2명
        continue
    p = lambda v: np.log1p(v / 100)
    known = (np.log(f["atk"] / f["ba"]) + p(f["sd"]) + p(fx[1] * 9.7 / 120) + p(fx[2] * 13 / 120)
             + sum(int(a) + int(b) for a, b in eng) * .0075 / 1.17)
    rows.append((f["cp"], np.log(ratio) - known, [f["es"], sum(g == "고" for _, _, g, _ in core), p(f["sp"]), np.mean([p(GEM[g]) for g in gems]), 1]))
cp, y, X = np.array([r[0] for r in rows]), np.array([r[1] for r in rows]), np.array([r[2] for r in rows], float)


def robust(M, t):
    b = np.linalg.lstsq(M, t, rcond=None)[0]
    for _ in range(50):
        e = t - M @ b
        w = np.sqrt(1 / (1 + (e / (2.5 * max(np.median(abs(e)) * 1.48, 2e-3))) ** 2))
        b = np.linalg.lstsq(M * w[:, None], t * w, rcond=None)[0]
    return b


b, n, rng = robust(X, y), len(y), np.random.default_rng(0)
se = np.std([robust(X[i], y[i]) for i in (rng.integers(0, n, n) for _ in range(300))], axis=0)
loo = np.array([(np.exp(X[i] @ robust(np.delete(X, i, 0), np.delete(y, i)) - y[i]) - 1) * 100 for i in range(n)])
result = {"n": n, "cp": (cp.min(), cp.max()), "coef": dict(zip(("esther", "ancient", "sp", "gem", "const"), b)),
          "median": np.median(abs(loo)), "p90": np.quantile(abs(loo), .9), "max": abs(loo).max()}
if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"딜러 {n}명, 전투력 {cp.min():,.0f}~{cp.max():,.0f} (제외: {skipped})")
    for k, v, e in zip(("에스더 무기", "고대 코어 1개", "스킬 위력", "보석", "상수"), b, se):
        print(f"  {k:<8} {v:7.3f} ± {e:.3f}")
    print(f"하나씩 빼고 맞힌 오차: 중앙값 {result['median']:.2f}%, 90% {result['p90']:.2f}%, 최대 {result['max']:.2f}%")
