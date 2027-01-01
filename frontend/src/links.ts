// 한 사건에 함께 나온 나라들을 잇는 선
import type { FeatureCollection, Geometry } from 'geojson'
import { LngLat } from 'maplibre-gl'
import type { Place } from './api'

const RAD = Math.PI / 180
type Vector = [number, number, number]

/** 지구 중심에서 그 장소를 향하는 화살표(길이 1) */
function toVector({ lng, lat }: Place): Vector {
  const flat = Math.cos(lat * RAD)
  return [flat * Math.cos(lng * RAD), flat * Math.sin(lng * RAD), Math.sin(lat * RAD)]
}

function toPoint([x, y, z]: Vector): [number, number] {
  return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD]
}

const mix = (a: Vector, b: Vector, t: number) =>
  a.map((value, i) => value * (1 - t) + b[i] * t) as Vector

/** 두 곳을 잇는 지구 위의 가장 짧은 길 */
function shortestPath(from: Place, to: Place) {
  const path: [number, number][] = []
  for (let i = 0; i <= 60; i++) {
    const point = toPoint(mix(toVector(from), toVector(to), i / 60))
    // 날짜변경선을 넘을 때 선이 지도를 가로지르지 않게, 앞 점과 이어지는 경도를 쓴다.
    const before = path.at(-1)?.[0] ?? point[0]
    path.push([point[0] + 360 * Math.round((before - point[0]) / 360), point[1]])
  }
  return path
}

/** 첫 나라와 나머지 나라를 잇는 선, 그리고 나라마다 점 하나 */
export function linkShapes(places: Place[]): FeatureCollection {
  const [first, ...others] = places.length > 1 ? places : []
  const shapes: Geometry[] = others.map((other) => ({
    type: 'LineString',
    coordinates: shortestPath(first, other),
  }))
  if (first) shapes.push({ type: 'MultiPoint', coordinates: places.map(({ lng, lat }) => [lng, lat]) })
  return {
    type: 'FeatureCollection',
    features: shapes.map((geometry) => ({ type: 'Feature', properties: {}, geometry })),
  }
}

/** 이은 나라들의 한가운데 */
export function middleOf(places: Place[]) {
  const sum = places.map(toVector).reduce((a, b) => a.map((value, i) => value + b[i]) as Vector)
  return new LngLat(...toPoint(sum))
}
