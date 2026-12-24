"""서버 없이 열리는 한 파일짜리 미리보기를 만든다.  사용: python tools/build_preview.py 출력.html"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.parser import parse, problems  # noqa: E402

html = (ROOT / "static/index.html").read_text("utf-8")
read = lambda n: (ROOT / "static" / n).read_text("utf-8")
demo = []
for raw in json.loads((ROOT / "data/demo_raw.json").read_text("utf-8")):
    c = parse(raw)
    c["problems"] = problems(c)
    demo.append(c)
data = json.dumps(demo, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
html = html.replace('<link rel="stylesheet" href="/static/style.css">', f"<style>\n{read('style.css')}</style>")
html = html.replace('<script src="/static/engine.js"></script>', f"<script>self.DEMO_DATA={data}</script>\n<script>\n{read('engine.js')}</script>")
html = html.replace('<script src="/static/app.js"></script>', f"<script>\n{read('app.js')}</script>")
Path(sys.argv[1]).write_text(html, "utf-8")
