import type { Map as MapLibreMap } from 'maplibre-gl'
import STARS from './stars.json' // [하늘의 경도, 하늘의 위도, 등급, 색(B-V)]
import { earthRotation, moonInSky, sunInSky } from './sun'
import type { SkyPosition } from './sun'

const RAD = Math.PI / 180
// 실제 크기(0.5도)로는 너무 작아 해와 달은 3배로 그린다. 자리와 모양은 실제와 같다.
const DISC_DEGREES = 0.5 * 3

/** 지도를 보는 사람 기준의 방향. behind가 0보다 크면 지구 뒤쪽 하늘이라 화면에 보일 수 있다. */
interface Direction {
  east: number
  north: number
  behind: number
}

/** 별의 색. 뜨거운 별은 푸르고 차가운 별은 붉다. */
function starColor(bv: number) {
  if (bv < 0) return '#b3c8ff'
  if (bv < 0.4) return '#e3eaff'
  if (bv < 0.8) return '#fffaf0'
  if (bv < 1.3) return '#ffe2b8'
  return '#ffc798'
}

function drawStar(context: CanvasRenderingContext2D, x: number, y: number, magnitude: number, bv: number) {
  const brightness = 5 - magnitude // 0(어두움)부터 6.5(시리우스)까지
  const circle = (radius: number, alpha: number) => {
    context.globalAlpha = alpha
    context.beginPath()
    context.arc(x, y, radius, 0, 2 * Math.PI)
    context.fill()
  }
  context.fillStyle = starColor(bv)
  const radius = 0.9 + brightness * 0.4
  if (brightness > 1.5) circle(radius * 2.6, 0.18) // 밝은 별은 둘레가 번진다
  circle(radius, Math.min(0.65 + brightness * 0.15, 1))
}

function drawSun(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  const glow = context.createRadialGradient(x, y, 0, x, y, radius * 9)
  glow.addColorStop(0, '#ffffff')
  glow.addColorStop(0.11, '#fffbe6') // 여기까지가 해, 나머지는 번진 빛
  glow.addColorStop(0.13, 'rgb(255 236 170 / 60%)')
  glow.addColorStop(0.4, 'rgb(255 214 120 / 15%)')
  glow.addColorStop(1, 'rgb(255 214 120 / 0%)')
  context.fillStyle = glow
  context.fillRect(x - radius * 9, y - radius * 9, radius * 18, radius * 18)
}

/** 달. 태양 쪽만 밝게 칠해 지금의 모양(초승달, 반달, 보름달)을 만든다. */
function drawMoon(context: CanvasRenderingContext2D, x: number, y: number, radius: number, moon: Direction, sun: Direction) {
  const cosAngle = moon.east * sun.east + moon.north * sun.north + moon.behind * sun.behind // 해와 달 사이의 각도
  const toSun = Math.atan2(-(sun.north - cosAngle * moon.north), sun.east - cosAngle * moon.east)
  context.save()
  context.translate(x, y)
  context.rotate(toSun) // 오른쪽이 태양 쪽이 되게 돌린다
  context.fillStyle = '#3d424d' // 그늘진 면
  context.beginPath()
  context.arc(0, 0, radius, 0, 2 * Math.PI)
  context.fill()
  context.fillStyle = '#f4f1e6' // 빛을 받는 면
  context.beginPath()
  context.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2)
  context.ellipse(0, 0, radius * Math.abs(cosAngle), radius, 0, Math.PI / 2, -Math.PI / 2, cosAngle > 0)
  context.fill()
  context.restore()
}

/** 지구본 뒤에, 지금 그 방향에 실제로 있는 별과 해와 달을 그린다. 지구본을 돌리면 함께 움직인다. */
export function addSky(map: MapLibreMap) {
  const canvas = document.createElement('canvas')
  canvas.className = 'sky'
  map.getContainer().prepend(canvas)
  const context = canvas.getContext('2d')!

  const draw = () => {
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    canvas.width = width * devicePixelRatio
    canvas.height = height * devicePixelRatio
    context.scale(devicePixelRatio, devicePixelRatio)
    context.translate(width / 2, height / 2)

    const now = new Date()
    const center = map.getCenter()
    const sinLat = Math.sin(center.lat * RAD)
    const cosLat = Math.cos(center.lat * RAD)
    const rotation = earthRotation(now)
    const distance = height / 2 / Math.tan((map.getVerticalFieldOfView() / 2) * RAD) // 눈과 화면 사이의 거리

    // 지도 가운데를 기준으로 동쪽, 북쪽, 지구 뒤쪽으로 얼마나 있는지 구한다.
    const look = ({ ra, dec }: SkyPosition): Direction => {
      const angle = (ra - rotation - center.lng) * RAD
      const sinDec = Math.sin(dec * RAD)
      const cosDec = Math.cos(dec * RAD)
      return {
        east: cosDec * Math.sin(angle),
        north: sinDec * cosLat - cosDec * Math.cos(angle) * sinLat,
        behind: -(sinDec * sinLat + cosDec * Math.cos(angle) * cosLat),
      }
    }
    const toScreen = ({ east, north, behind }: Direction) =>
      [(east / behind) * distance, (-north / behind) * distance] as const

    for (const [ra, dec, magnitude, bv] of STARS) {
      const star = look({ ra, dec })
      if (star.behind > 0) drawStar(context, ...toScreen(star), magnitude, bv)
    }
    context.globalAlpha = 1
    const radius = (distance * DISC_DEGREES * RAD) / 2
    const sun = look(sunInSky(now))
    const moon = look(moonInSky(now))
    if (sun.behind > 0) drawSun(context, ...toScreen(sun), radius)
    if (moon.behind > 0) drawMoon(context, ...toScreen(moon), radius, moon, sun)
  }

  draw()
  map.on('move', draw)
  map.on('resize', draw)
  return () => {
    map.off('move', draw)
    map.off('resize', draw)
    canvas.remove()
  }
}
