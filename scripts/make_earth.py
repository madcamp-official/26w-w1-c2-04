"""NASA 사진 두 장을 우리 지도(메르카토르)에 맞게 펴서 frontend/public에 넣는다.

- earth/{z}/{x}/{y}.webp: 구름 없는 낮의 지구(Blue Marble, 1월). 보이는 곳만 받도록 조각으로 나눈다.
- city-lights.webp: 밤 지구 사진(Black Marble 2016)에서 골라낸 도시 불빛

사진은 바뀌지 않으므로 다시 실행할 일은 거의 없다.
실행: python -m pip install pillow; python scripts/make_earth.py
"""
import io
import math
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

NASA = "https://assets.science.nasa.gov/content/dam/science/esd/eo/images"
DAY_URL = f"{NASA}/bmng/bmng-topography-bathymetry/january/world.topo.bathy.200401.3x21600x10800.jpg"
NIGHT_URL = f"{NASA}/imagerecords/144000/144898/BlackMarble_2016_3km.jpg"
PUBLIC = Path(__file__).resolve().parents[1] / "frontend" / "public"
SIZE = 4096
TILE = 512  # 조각 하나의 크기
DAY_ZOOM = 5  # 가장 자세한 조각의 단계. 가로세로 32개, 모두 16384픽셀이다.

Image.MAX_IMAGE_PIXELS = None  # NASA 사진이 커서 나오는 경고를 끈다


def download(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return Image.open(io.BytesIO(response.read())).convert("RGB")


def to_mercator(photo, size, top=0, height=None):
    """사진은 위도 간격이 일정하다. 메르카토르에 맞게 여덟 줄씩 늘이거나 줄여 옮긴다.

    가로세로 size픽셀인 세계지도에서 top번째 줄부터 height줄만 만든다.
    """
    def photo_row(y):
        latitude = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / size))))
        return (90 - latitude) / 180 * photo.height

    result = Image.new(photo.mode, (size, height or size))
    for y in range(0, result.height, 8):
        box = (0, photo_row(top + y), photo.width, photo_row(top + y + 8))
        result.paste(photo.resize((size, 8), Image.Resampling.LANCZOS, box), (0, y))
    return result


def save_tiles(image, zoom, top=0):
    """그림을 조각으로 잘라 저장한다. top은 첫 줄의 조각 번호다."""
    for x in range(image.width // TILE):
        for y in range(image.height // TILE):
            path = PUBLIC / "earth" / str(zoom) / str(x) / f"{top + y}.webp"
            path.parent.mkdir(parents=True, exist_ok=True)
            box = (x * TILE, y * TILE, (x + 1) * TILE, (y + 1) * TILE)
            image.crop(box).save(path, quality=76, method=4)


def make_day(photo):
    # 가장 자세한 지도는 메모리에 다 올리기에 커서 한 줄씩 만든다.
    size = TILE * 2**DAY_ZOOM
    half = Image.new("RGB", (size // 2, size // 2))
    for row in range(2**DAY_ZOOM):
        strip = to_mercator(photo, size, row * TILE, TILE)
        strip = strip.filter(ImageFilter.UnsharpMask(radius=1.2, percent=70, threshold=2))
        save_tiles(strip, DAY_ZOOM, row)
        half.paste(strip.reduce(2), (0, row * TILE // 2))
    # 나머지 단계는 절반씩 줄여 만든다.
    for zoom in range(DAY_ZOOM - 1, -1, -1):
        save_tiles(half, zoom)
        half = half.reduce(2)


def make_lights(photo):
    # 땅과 눈은 어둡고 푸르며, 불빛은 밝고 노랗다. 초록 값이 큰 곳만 남기면 불빛만 남는다.
    core = photo.getchannel("G").point(lambda value: round(255 * (max(value - 60, 0) / 195) ** 0.45))

    # 불빛 둘레에 좁고 밝은 빛과 넓고 옅은 빛을 더해 번쩍이게 한다.
    def glow(radius, strength):
        return core.filter(ImageFilter.GaussianBlur(radius)).point(lambda value: min(round(value * strength), 255))

    halo = ImageChops.add(glow(2, 1.2), glow(8, 0.8))
    # 둘레는 주황색, 가운데로 갈수록 흰색에 가깝다.
    orange = Image.new("RGB", photo.size, (255, 168, 64))
    white = Image.new("RGB", photo.size, (255, 244, 208))
    image = Image.composite(white, orange, core)
    image.putalpha(ImageChops.add(core, halo))
    return image


if __name__ == "__main__":
    make_day(download(DAY_URL))
    make_lights(to_mercator(download(NIGHT_URL), SIZE)).save(PUBLIC / "city-lights.webp", quality=75, method=6)
