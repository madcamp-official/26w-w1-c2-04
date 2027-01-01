// 같은 사건에 함께 나온 나라들을 지도 위로 띄운 포물선으로 잇는다.
import { LngLat } from 'maplibre-gl'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { CountryLink, Place } from './api'

const RAD = Math.PI / 180
const COLOR = '#7dfcf2'
const STEPS = 64 // 선 하나를 나누는 수
const GROW_MS = 1400 // 선이 끝까지 뻗는 시간

type Vector = [number, number, number]
type ScreenPoint = { x: number; y: number; hidden: boolean }

/** 지구 중심에서 그 장소를 향하는 화살표(길이 1) */
function toVector({ lng, lat }: { lng: number; lat: number }): Vector {
  const flat = Math.cos(lat * RAD)
  return [flat * Math.cos(lng * RAD), flat * Math.sin(lng * RAD), Math.sin(lat * RAD)]
}

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** 이은 나라들을 보기 좋은 곳. 한가운데보다 남쪽에서 봐야 떠 있는 선이 굽어 보인다. */
export function viewOf(places: Place[]) {
  const [x, y, z] = places.map(toVector).reduce((a, b) => a.map((value, i) => value + b[i]) as Vector)
  return new LngLat(Math.atan2(y, x) / RAD, Math.max(Math.atan2(z, Math.hypot(x, y)) / RAD - 25, -60))
}

/** 땅에서 떠 있는 정도. 양 끝은 0, 가운데가 1인 포물선이다. */
const arc = (t: number) => 4 * t * (1 - t)

/** 지구본: 두 곳을 잇는 가장 짧은 길을 하늘로 띄운 뒤, 보는 사람의 화면 위치로 바꾼다. */
function globeCurve(map: MapLibreMap, from: Place, to: Place): ScreenPoint[] {
  const { clientWidth, clientHeight } = map.getContainer()
  const center = map.getCenter()
  const up = toVector(center)
  const east = toVector({ lng: center.lng + 90, lat: 0 })
  const north = toVector({ lng: center.lng, lat: center.lat + 90 })
  const eye = clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() / 2) * RAD) // 눈과 땅 사이의 거리
  const radius = (512 * 2 ** map.getZoom()) / (2 * Math.PI) / Math.cos(center.lat * RAD) // 지구의 반지름

  const a = toVector(from)
  const b = toVector(to)
  const angle = Math.acos(Math.min(Math.max(dot(a, b), -1), 1))
  const height = 0.02 + 0.06 * angle // 먼 나라일수록 높이 띄운다. 지구 반지름이 1이다.

  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS
    const size = 1 + height * arc(t)
    const point = a.map(
      (value, axis) => ((value * Math.sin((1 - t) * angle) + b[axis] * Math.sin(t * angle)) / Math.sin(angle)) * size,
    ) as Vector
    const x = dot(point, east) * radius
    const y = dot(point, north) * radius
    const z = dot(point, up) * radius
    const scale = eye / (eye + radius - z)
    // 지구의 가장자리보다 뒤에 있고, 지구 그림 안쪽에 겹치면 지구에 가려진다.
    const toEye = eye + radius
    const edge = (radius * eye) / Math.sqrt(toEye ** 2 - radius ** 2)
    const hidden = z < radius ** 2 / toEye && Math.hypot(x, y) * scale < edge
    return { x: clientWidth / 2 + x * scale, y: clientHeight / 2 - y * scale, hidden }
  })
}

/** 평면 지도: 두 곳을 곧게 잇고 가운데를 위로 들어 올린다. 태평양을 건너는 쪽이 가까우면 그쪽으로 잇는다. */
function flatCurve(map: MapLibreMap, from: Place, to: Place): ScreenPoint[] {
  const toLng = to.lng + 360 * Math.round((from.lng - to.lng) / 360)
  // 지도는 옆으로 되풀이된다. 화면 가운데에 가까운 쪽에 그린다.
  const shift = 360 * Math.round((map.getCenter().lng - (from.lng + toLng) / 2) / 360)
  const a = map.project([from.lng + shift, from.lat])
  const b = map.project([toLng + shift, to.lat])
  const height = 0.15 * a.dist(b)
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - height * arc(t), hidden: false }
  })
}

function drawCurve(context: CanvasRenderingContext2D, curve: ScreenPoint[], time: number) {
  const grown = Math.min(time / GROW_MS, 1)
  const end = (1 - (1 - grown) ** 3) * STEPS // 빠르게 출발해 천천히 닿는다

  context.beginPath()
  curve.forEach(({ x, y, hidden }, i) => {
    if (i > end) return
    if (i === 0 || hidden || curve[i - 1].hidden) context.moveTo(x, y)
    else context.lineTo(x, y)
  })
  context.setLineDash([9, 7])
  context.lineDashOffset = -time / 28 // 점선이 상대 나라 쪽으로 흐른다
  context.stroke()
  // 넓고 옅은 선을 겹쳐 빛나게 한다.
  context.setLineDash([])
  context.lineWidth *= 3.5
  context.globalAlpha *= 0.18
  context.stroke()
  context.lineWidth /= 3.5
  context.globalAlpha /= 0.18

  // 양 끝의 점. 도착한 나라에서는 선이 닿는 순간 물결이 한 번 퍼진다.
  if (!curve[0].hidden) drawEnd(context, curve[0])
  const last = curve[STEPS]
  if (grown < 1 || last.hidden) return
  drawEnd(context, last)
  const wave = (time - GROW_MS) / 900
  if (wave < 1) {
    context.globalAlpha = 1 - wave
    context.setLineDash([])
    context.beginPath()
    context.arc(last.x, last.y, 6 + wave * 40, 0, 2 * Math.PI)
    context.stroke()
    context.globalAlpha = 1
  }
}

function drawEnd(context: CanvasRenderingContext2D, { x, y }: ScreenPoint) {
  context.beginPath()
  context.arc(x, y, 4, 0, 2 * Math.PI)
  context.fill()
}

/**
 * 나라의 짝마다 포물선을 잇는다. 지울 때 부를 함수를 돌려준다.
 * strong이면 펼친 사건의 선이라 굵게, 아니면 함께 나온 사건이 많을수록 굵게 그린다.
 */
export function addLinks(map: MapLibreMap, links: CountryLink[], globe: boolean, strong: boolean) {
  const canvas = document.createElement('canvas')
  canvas.className = 'links'
  canvas.style.opacity = strong ? '1' : '0.75'
  map.getCanvas().after(canvas) // 지도보다 위, 점과 이름표보다 아래
  const context = canvas.getContext('2d')!
  const most = Math.max(...links.map((link) => link.story_count))
  const start = performance.now()
  let frame = 0

  const draw = () => {
    const { clientWidth, clientHeight } = map.getContainer()
    canvas.width = clientWidth * devicePixelRatio // 크기를 정하면 앞 그림도 지워진다
    canvas.height = clientHeight * devicePixelRatio
    context.scale(devicePixelRatio, devicePixelRatio)
    context.strokeStyle = COLOR
    context.fillStyle = '#eafffd'
    links.forEach(({ places: [from, to], story_count }, i) => {
      const time = performance.now() - start - i * 250 // 하나씩 차례로 잇는다
      if (time < 0) return
      context.lineWidth = strong ? 2.5 : 1 + 1.5 * (story_count / most)
      drawCurve(context, (globe ? globeCurve : flatCurve)(map, from, to), time)
    })
  }
  const animate = () => {
    draw()
    frame = requestAnimationFrame(animate)
  }

  if (links.length) animate()
  map.on('render', draw) // 지도를 움직일 때 선이 늦게 따라오지 않게 한다
  return () => {
    cancelAnimationFrame(frame)
    map.off('render', draw)
    canvas.remove()
  }
}
