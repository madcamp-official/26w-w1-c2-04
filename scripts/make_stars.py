"""예일 밝은 별 목록(BSC5)에서 눈에 잘 보이는 별만 골라 frontend/src/stars.json을 만든다.

별은 바뀌지 않으므로 다시 실행할 일은 거의 없다. 실행: python scripts/make_stars.py
"""
import gzip
import json
import urllib.request
from pathlib import Path

URL = "http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz"
OUTPUT = Path(__file__).resolve().parents[1] / "frontend" / "src" / "stars.json"
FAINTEST = 5.0  # 등급. 숫자가 작을수록 밝고, 맨눈의 한계는 6등급쯤이다.

with urllib.request.urlopen(URL, timeout=60) as response:
    lines = gzip.decompress(response.read()).decode("ascii", "replace").splitlines()

stars = []
for line in lines:
    magnitude = line[102:107].strip()
    if not line[75:77].strip() or not magnitude or float(magnitude) > FAINTEST:
        continue
    # 하늘의 경도(적경)는 시·분·초, 위도(적위)는 도·분·초로 적혀 있다.
    ra = (int(line[75:77]) + int(line[77:79]) / 60 + float(line[79:83]) / 3600) * 15
    dec = int(line[84:86]) + int(line[86:88]) / 60 + int(line[88:90]) / 3600
    if line[83] == "-":
        dec = -dec
    color = float(line[109:114].strip() or 0)  # B-V. 작을수록 푸르고 클수록 붉다.
    stars.append([round(ra, 2), round(dec, 2), float(magnitude), color])

OUTPUT.write_text(json.dumps(stars, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(f"별 {len(stars)}개 -> {OUTPUT}")
