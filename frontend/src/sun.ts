import type { LightSpecification, Map as MapLibreMap, RasterTileSource } from 'maplibre-gl'

const RAD = Math.PI / 180

/** 2000년 1월 1일 정오(UTC)부터 지난 날수. 천문 계산의 기준 시각이다. */
const daysSince2000 = (date: Date) => date.getTime() / 86400000 - 10957.5

/** 지구가 별에 대해 돈 각도(도). 하늘의 경도에서 이 값을 빼면 지구의 경도가 된다. */
export const earthRotation = (date: Date) => 280.46062 + 360.98564737 * daysSince2000(date)

/** 지금 태양이 머리 바로 위에 있는 곳의 경도와 위도. 오차는 0.01도쯤이다(미국 해군성 천문대의 근사식). */
export function sunPosition(date: Date) {
  const days = daysSince2000(date)
  const anomaly = (357.529 + 0.98560028 * days) * RAD
  const longitude = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const tilt = 23.439 * RAD // 지구 자전축의 기울기
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude)) / RAD
  const lng = (((ra - earthRotation(date) + 180) % 360) + 360) % 360 - 180
  return { lng, lat: Math.asin(Math.sin(tilt) * Math.sin(longitude)) / RAD }
}

/** 그곳에서 본 태양의 높이(도). 0보다 작으면 태양이 진 것이다. */
export function sunAltitude(sun: { lng: number; lat: number }, lng: number, lat: number) {
  const sine =
    Math.sin(lat * RAD) * Math.sin(sun.lat * RAD) +
    Math.cos(lat * RAD) * Math.cos(sun.lat * RAD) * Math.cos((lng - sun.lng) * RAD)
  return Math.asin(sine) / RAD
}

/** 세계지도 크기의 그림에 밤인 곳만 어둡게 칠한다. */
export function nightImage(date: Date) {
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
      // 해가 지면 어두워지기 시작해, 18도 아래로 내려가면(천문박명의 끝) 완전한 밤이다.
      const darkness = Math.min(Math.max(-altitude / 18, 0), 1)
      image.data.set([8, 16, 44, darkness * 165], (y * size + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

/** 대기의 빛나는 테두리도 태양 쪽이 밝도록, 태양의 방향을 MapLibre의 각도로 바꾼다. */
function sunLight(date: Date): LightSpecification {
  const sun = sunPosition(date)
  const x = Math.cos(sun.lat * RAD) * Math.sin(sun.lng * RAD)
  const y = Math.sin(sun.lat * RAD)
  const z = Math.cos(sun.lat * RAD) * Math.cos(sun.lng * RAD)
  return { anchor: 'map', position: [1.5, Math.atan2(x, -y) / RAD, Math.acos(-z) / RAD] }
}

/** 지금 시각의 낮과 밤을 지도에 그린다. */
export function showDayNight(map: MapLibreMap) {
  const now = new Date()
  map.getSource<RasterTileSource>('night')?.setTiles([nightImage(now)])
  map.setLight(sunLight(now))
}
