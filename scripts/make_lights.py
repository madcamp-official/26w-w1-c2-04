"""NASA의 밤 지구 사진(Black Marble 2016)에서 도시 불빛만 골라 frontend/public/city-lights.webp를 만든다.

사진은 바뀌지 않으므로 다시 실행할 일은 거의 없다.
실행: python -m pip install pillow; python scripts/make_lights.py
"""
import io
import math
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

URL = (
    "https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords"
    "/144000/144898/BlackMarble_2016_01deg.jpg"
)
OUTPUT = Path(__file__).resolve().parents[1] / "frontend" / "public" / "city-lights.webp"
SIZE = 2048

with urllib.request.urlopen(URL, timeout=60) as response:
    photo = Image.open(io.BytesIO(response.read())).convert("RGB")

# 땅과 눈은 어둡고 푸르며, 불빛은 밝고 노랗다. 초록 값이 큰 곳만 남기면 불빛만 남는다.
green = photo.getchannel("G").resize((SIZE, 1800), Image.Resampling.LANCZOS)
light = green.point(lambda value: round(255 * (max(value - 62, 0) / 193) ** 0.45))
# 작은 도시도 보이도록 둘레가 조금 번지게 한다.
light = ImageChops.lighter(light, light.filter(ImageFilter.GaussianBlur(1.5)))

# 사진은 위도 간격이 일정하다. 우리 지도(메르카토르)에 맞게 한 줄씩 옮긴다.
alpha = Image.new("L", (SIZE, SIZE))
for y in range(SIZE):
    latitude = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 0.5) / SIZE))))
    row = int((90 - latitude) * 10)
    alpha.paste(light.crop((0, row, SIZE, row + 1)), (0, y))

image = Image.new("RGB", (SIZE, SIZE), (255, 222, 150))
image.putalpha(alpha)
image.save(OUTPUT, quality=80, method=6)
print(f"{OUTPUT} ({OUTPUT.stat().st_size // 1024}KB)")
