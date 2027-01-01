// 배경 지도와 확대 단계.
import { setWorkerUrl } from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { MapLevel, Place, PlaceLevel } from './api'

// MapLibre는 지도 계산을 별도 작업자(worker)에 맡긴다. 그 파일의 위치를 알려 준다.
setWorkerUrl(workerUrl)

// 확대 정도가 이 값을 넘으면 국내를 시도, 시군구로 나눈다.
const SIDO_ZOOM = 5
const SIGUNGU_ZOOM = 8

export function levelOfZoom(zoom: number): MapLevel {
  if (zoom >= SIGUNGU_ZOOM) return 'sigungu'
  if (zoom >= SIDO_ZOOM) return 'sido'
  return 'country'
}

// 검색 결과로 옮겨 갈 때, 장소가 넓을수록 덜 확대한다.
export const FOCUS_ZOOM: Record<PlaceLevel, number> = { country: 3.5, sido: 7, sigungu: 9, city: 9 }

/** 지도가 움직여 갈 곳. 같은 장소를 다시 골라도 움직이도록 매번 새 객체로 만든다. */
export interface Focus {
  place: Place
}

const LAND = '#f7f5f0'
const BORDER = '#b3bcc2'

// 외부 지도 서버 없이, 경계 파일 세 개로 배경 지도를 그린다.
// 확대하면 대한민국은 나라 경계 대신 더 자세한 시도·시군구 경계로 바꿔 그린다.
export const mapStyle: StyleSpecification = {
  version: 8,
  sources: {
    countries: {
      type: 'geojson',
      data: '/countries.geojson',
      attribution: '경계: Natural Earth',
    },
    sido: {
      type: 'geojson',
      data: '/korea-sido.geojson',
      attribution: '통계청 SGIS, vuski/admdongkor (CC BY 4.0)',
    },
    sigungu: { type: 'geojson', data: '/korea-sigungu.geojson' },
  },
  layers: [
    { id: 'sea', type: 'background', paint: { 'background-color': '#dbe7ee' } },
    {
      id: 'land',
      type: 'fill',
      source: 'countries',
      filter: ['!=', ['get', 'id'], 'KR'],
      paint: { 'fill-color': LAND },
    },
    {
      id: 'border',
      type: 'line',
      source: 'countries',
      filter: ['!=', ['get', 'id'], 'KR'],
      paint: { 'line-color': BORDER },
    },
    {
      id: 'korea-land',
      type: 'fill',
      source: 'countries',
      filter: ['==', ['get', 'id'], 'KR'],
      maxzoom: SIDO_ZOOM,
      paint: { 'fill-color': LAND },
    },
    {
      id: 'korea-border',
      type: 'line',
      source: 'countries',
      filter: ['==', ['get', 'id'], 'KR'],
      maxzoom: SIDO_ZOOM,
      paint: { 'line-color': BORDER },
    },
    { id: 'sido-land', type: 'fill', source: 'sido', minzoom: SIDO_ZOOM, paint: { 'fill-color': LAND } },
    {
      id: 'sigungu-border',
      type: 'line',
      source: 'sigungu',
      minzoom: SIGUNGU_ZOOM,
      paint: { 'line-color': BORDER },
    },
    {
      id: 'sido-border',
      type: 'line',
      source: 'sido',
      minzoom: SIDO_ZOOM,
      paint: { 'line-color': '#8896a0', 'line-width': 1.2 },
    },
  ],
}

export const globeStyle: StyleSpecification = {
  ...mapStyle,
  projection: { type: 'vertical-perspective' }, // 끝까지 확대해도 평면으로 바뀌지 않는 지구본
  sky: { 'atmosphere-blend': 0.8 },
}
