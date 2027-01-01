import type { LightSpecification, Map as MapLibreMap, RasterTileSource } from 'maplibre-gl'

const RAD = Math.PI / 180
const sin = (degree: number) => Math.sin(degree * RAD)
const cos = (degree: number) => Math.cos(degree * RAD)

/** 하늘에서의 자리. ra는 하늘의 경도(적경), dec은 하늘의 위도(적위). 단위는 도. */
export interface SkyPosition {
  ra: number
  dec: number
}

/** 2000년 1월 1일 정오(UTC)부터 지난 날수. 천문 계산의 기준 시각이다. */
const daysSince2000 = (date: Date) => date.getTime() / 86400000 - 10957.5

/** 지구가 별에 대해 돈 각도(도). 하늘의 경도에서 이 값을 빼면 지구의 경도가 된다. */
export const earthRotation = (date: Date) => 280.46062 + 360.98564737 * daysSince2000(date)

/** 태양이 지나는 길(황도)을 기준으로 한 자리를, 지구의 적도를 기준으로 바꾼다. */
function fromEcliptic(lng: number, lat: number): SkyPosition {
  const tilt = 23.439 // 지구 자전축의 기울기
  const x = cos(lat) * cos(lng)
  const y = cos(tilt) * cos(lat) * sin(lng) - sin(tilt) * sin(lat)
  const z = sin(tilt) * cos(lat) * sin(lng) + cos(tilt) * sin(lat)
  return { ra: Math.atan2(y, x) / RAD, dec: Math.asin(z) / RAD }
}

/** 태양의 자리. 오차는 0.01도쯤이다(미국 해군성 천문대의 근사식). */
export function sunInSky(date: Date) {
  const days = daysSince2000(date)
  const anomaly = 357.529 + 0.98560028 * days
  return fromEcliptic(280.459 + 0.98564736 * days + 1.915 * sin(anomaly) + 0.02 * sin(2 * anomaly), 0)
}

/** 달의 자리. 오차는 0.3도쯤이다(Astronomical Almanac의 근사식). */
export function moonInSky(date: Date) {
  const t = daysSince2000(date) / 36525 // 100년 단위
  const lng =
    218.32 + 481267.881 * t +
    6.29 * sin(135.0 + 477198.87 * t) - 1.27 * sin(259.3 - 413335.36 * t) +
    0.66 * sin(235.7 + 890534.22 * t) + 0.21 * sin(269.9 + 954397.74 * t) -
    0.19 * sin(357.5 + 35999.05 * t) - 0.11 * sin(186.5 + 966404.03 * t)
  const lat =
    5.13 * sin(93.3 + 483202.02 * t) + 0.28 * sin(228.2 + 960400.89 * t) -
    0.28 * sin(318.3 + 6003.15 * t) - 0.17 * sin(217.6 - 407332.21 * t)
  return fromEcliptic(lng, lat)
}

/** 지금 태양이 머리 바로 위에 있는 곳의 경도와 위도 */
export function sunPosition(date: Date) {
  const { ra, dec } = sunInSky(date)
  return { lng: ((((ra - earthRotation(date) + 180) % 360) + 360) % 360) - 180, lat: dec }
}

/** 그곳에서 본 태양의 높이(도). 0보다 작으면 태양이 진 것이다. */
export function sunAltitude(sun: { lng: number; lat: number }, lng: number, lat: number) {
  return Math.asin(sin(lat) * sin(sun.lat) + cos(lat) * cos(sun.lat) * cos(lng - sun.lng)) / RAD
}

/**
 * 세계지도 크기의 그림에 밤인 곳만 칠한다.
 * 해가 지면 옅게 시작해, 지평선 아래 fullAt도까지 내려가면 가장 진해진다.
 */
function paintNight(date: Date, [r, g, b, opacity]: number[], fullAt: number) {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  const image = context.createImageData(size, size)
  const sun = sunPosition(date)
  for (let y = 0; y < size; y++) {
    // 지도(메르카토르)의 세로 위치를 위도로 바꾼다.
    const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / size))) / RAD
    for (let x = 0; x < size; x++) {
      const altitude = sunAltitude(sun, ((x + 0.5) / size) * 360 - 180, lat)
      const strength = Math.min(Math.max(-altitude / fullAt, 0), 1)
      image.data.set([r, g, b, strength * opacity], (y * size + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  return canvas
}

/** 밤의 그늘. 태양이 18도 아래로 내려가면(천문박명의 끝) 완전한 밤이다. */
export const nightShade = (date: Date) => paintNight(date, [6, 11, 32, 205], 18)

/** 밤의 그늘 위에 도시 불빛을 켠다. 불빛은 해가 지고 6도 내려갈 때까지(시민박명) 차례로 켜진다. */
function nightWithLights(date: Date, lights: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = lights.width
  const context = canvas.getContext('2d')!
  const draw = (image: CanvasImageSource) => context.drawImage(image, 0, 0, canvas.width, canvas.height)
  draw(lights)
  context.globalCompositeOperation = 'destination-in' // 밤인 곳의 불빛만 남긴다
  draw(paintNight(date, [0, 0, 0, 255], 6))
  context.globalCompositeOperation = 'destination-over' // 그늘은 불빛 아래에 깐다
  draw(nightShade(date))
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
}

/** 대기의 빛나는 테두리도 태양 쪽이 밝도록, 태양의 방향을 MapLibre의 각도로 바꾼다. */
function sunLight(date: Date): LightSpecification {
  const sun = sunPosition(date)
  const x = cos(sun.lat) * sin(sun.lng)
  const y = sin(sun.lat)
  const z = cos(sun.lat) * cos(sun.lng)
  return { anchor: 'map', position: [1.5, Math.atan2(x, -y) / RAD, Math.acos(-z) / RAD] }
}

/** 낮과 밤을 지금 시각에 맞추고 1분마다 다시 그린다. 그만둘 때 부를 함수를 돌려준다. */
export function startDayNight(map: MapLibreMap) {
  const lights = new Image()
  let stopped = false
  let url = ''

  const update = async () => {
    const now = new Date()
    map.setLight(sunLight(now))
    const image = await nightWithLights(now, lights)
    if (stopped || !image) return
    URL.revokeObjectURL(url) // 지난 그림은 버린다
    url = URL.createObjectURL(image)
    map.getSource<RasterTileSource>('night')?.setTiles([url])
  }

  lights.onload = update
  lights.src = '/city-lights.webp'
  const timer = setInterval(() => lights.complete && update(), 60_000)
  return () => {
    stopped = true
    clearInterval(timer)
    URL.revokeObjectURL(url)
  }
}
