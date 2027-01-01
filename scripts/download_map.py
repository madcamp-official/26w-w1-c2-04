"""배경 지도 조각(vector tile)을 map-tiles 폴더에 내려받는다. 약 140MB, 1~2분. 처음 한 번만 실행한다.

    python scripts/download_map.py

OpenStreetMap으로 만든 Protomaps의 세계 지도(140GB)에서 필요한 부분만 골라 받는다.
세계는 확대 6까지, 한국은 확대 12까지다. 파일의 짜임은 PMTiles v3 설명서를 따른다.
https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
"""
import gzip
import math
import struct
import urllib.request
from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

# 오래된 날짜의 파일은 지워진다. 404가 나오면 https://maps.protomaps.com/builds 에서 최근 날짜로 바꾼다.
URL = "https://build.protomaps.com/20261231.pmtiles"
OUTPUT = Path(__file__).resolve().parents[1] / "map-tiles"
AREAS = [  # 확대 단계, (서쪽, 남쪽, 동쪽, 북쪽)
    (range(0, 7), (-180, -85, 180, 85)),
    (range(7, 13), (124.5, 33, 131, 38.7)),
]


def read(start: int, length: int) -> bytes:
    headers = {"Range": f"bytes={start}-{start + length - 1}", "User-Agent": "news-map"}
    request = urllib.request.Request(URL, headers=headers)
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def read_directory(data: bytes) -> list[tuple[int, int, int, int]]:
    """목차를 (첫 조각 번호, 같은 조각이 이어지는 수, 길이, 위치)의 목록으로 푼다."""

    def numbers():
        value = shift = 0
        for byte in gzip.decompress(data):
            value |= (byte & 127) << shift
            shift += 7
            if byte < 128:
                yield value
                value = shift = 0

    number = numbers()
    count = next(number)
    ids, total = [], 0
    for _ in range(count):
        total += next(number)
        ids.append(total)
    runs = [next(number) for _ in range(count)]
    lengths = [next(number) for _ in range(count)]
    offsets = []
    for i in range(count):
        value = next(number)  # 0이면 앞 조각의 바로 뒤에 있다는 뜻이다
        offsets.append(value - 1 if value else offsets[i - 1] + lengths[i - 1])
    return list(zip(ids, runs, lengths, offsets))


def tile_id(z: int, x: int, y: int) -> int:
    """조각의 번호. 가까운 조각끼리 번호도 가깝도록 힐베르트 곡선을 따라 매긴다."""
    number = (4**z - 1) // 3
    size = half = 2**z
    while half := half // 2:
        right, bottom = bool(x & half), bool(y & half)
        number += half * half * ((3 * right) ^ bottom)
        if not bottom:
            if right:
                x, y = size - 1 - x, size - 1 - y
            x, y = y, x
    return number


def tiles_in(z: int, west: float, south: float, east: float, north: float):
    def row(lat):
        return int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**z)

    def column(lng):
        return min(int((lng + 180) / 360 * 2**z), 2**z - 1)

    for x in range(column(west), column(east) + 1):
        for y in range(row(north), row(south) + 1):
            yield z, x, y


def find_tiles() -> list[tuple[int, int, tuple[int, int, int]]]:
    """받을 조각의 (파일 안의 위치, 길이, 이름)."""
    root_at, root_size, _, _, leaf_at, _, data_at, _ = struct.unpack("<8Q", read(0, 127)[8:72])
    root = read_directory(read(root_at, root_size))
    leaves = {}
    found = []
    for zooms, area in AREAS:
        for z in zooms:
            for tile in tiles_in(z, *area):
                number, directory = tile_id(*tile), root
                while True:
                    at = bisect_right(directory, number, key=lambda entry: entry[0]) - 1
                    first, run, length, offset = directory[at]
                    if run:
                        break
                    if offset not in leaves:  # run이 0이면 조각이 아니라 더 자세한 목차다
                        leaves[offset] = read_directory(read(leaf_at + offset, length))
                    directory = leaves[offset]
                if number < first + run:
                    found.append((data_at + offset, length, tile))
    return sorted(found)


def group(tiles: list) -> list[list]:
    """파일 안에서 가까이 있는 조각끼리 묶어 한 번에 받는다."""
    groups = [[tiles[0]]]
    for tile in tiles[1:]:
        first, last = groups[-1][0], groups[-1][-1]
        if tile[0] - last[0] - last[1] < 50_000 and tile[0] - first[0] < 4_000_000:
            groups[-1].append(tile)
        else:
            groups.append([tile])
    return groups


def download(tiles: list) -> int:
    start = tiles[0][0]
    data = read(start, tiles[-1][0] + tiles[-1][1] - start)
    for offset, length, (z, x, y) in tiles:
        path = OUTPUT / str(z) / str(x) / f"{y}.mvt.gz"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data[offset - start : offset - start + length])
    return len(tiles)


if __name__ == "__main__":
    print("받을 조각을 찾는 중...", flush=True)
    tiles = find_tiles()
    done = 0
    with ThreadPoolExecutor(6) as pool:
        for count in pool.map(download, group(tiles)):
            done += count
            print(f"\r{done}/{len(tiles)}", end="", flush=True)
    print(f"\n끝. {OUTPUT}")
