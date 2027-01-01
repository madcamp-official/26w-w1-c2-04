import type { Map as MapLibreMap } from 'maplibre-gl'
import STARS from './stars.json' // [하늘의 경도, 하늘의 위도, 등급, 색(B-V)]
import { earthRotation } from './sun'

const RAD = Math.PI / 180

/** 별의 색. 뜨거운 별은 푸르고 차가운 별은 붉다. */
function starColor(bv: number) {
  if (bv < 0) return '#b3c8ff'
  if (bv < 0.4) return '#e3eaff'
  if (bv < 0.8) return '#fffaf0'
  if (bv < 1.3) return '#ffe2b8'
  return '#ffc798'
}

/** 지구본 뒤에, 지금 그 방향에 실제로 있는 별을 그린다. 지구본을 돌리면 별도 함께 움직인다. */
export function addStars(map: MapLibreMap) {
  const canvas = document.createElement('canvas')
  canvas.className = 'stars'
  map.getContainer().prepend(canvas)
  const context = canvas.getContext('2d')!

  const draw = () => {
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    canvas.width = width * devicePixelRatio
    canvas.height = height * devicePixelRatio
    context.scale(devicePixelRatio, devicePixelRatio)
    context.translate(width / 2, height / 2)

    const center = map.getCenter()
    const sinLat = Math.sin(center.lat * RAD)
    const cosLat = Math.cos(center.lat * RAD)
    const rotation = earthRotation(new Date())
    const distance = height / 2 / Math.tan((map.getVerticalFieldOfView() / 2) * RAD) // 눈과 화면 사이의 거리

    for (const [ra, dec, magnitude, bv] of STARS) {
      // 지도 가운데를 기준으로 별이 동쪽, 북쪽, 지구 뒤쪽으로 얼마나 있는지 구한다.
      const angle = (ra - rotation - center.lng) * RAD
      const sinDec = Math.sin(dec * RAD)
      const cosDec = Math.cos(dec * RAD)
      const east = cosDec * Math.sin(angle)
      const north = sinDec * cosLat - cosDec * Math.cos(angle) * sinLat
      const behind = -(sinDec * sinLat + cosDec * Math.cos(angle) * cosLat)
      if (behind <= 0) continue // 보는 사람 뒤에 있는 별

      const brightness = 5 - magnitude // 0(겨우 보임)부터 6.5(시리우스)까지
      context.globalAlpha = Math.min(0.45 + brightness * 0.2, 1)
      context.fillStyle = starColor(bv)
      context.beginPath()
      context.arc((east / behind) * distance, (-north / behind) * distance, 0.8 + brightness * 0.35, 0, 2 * Math.PI)
      context.fill()
    }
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
