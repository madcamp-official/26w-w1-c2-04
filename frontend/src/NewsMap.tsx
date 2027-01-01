import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { MapLevel, MapPlace, Place, PlaceLevel } from './api'

// MapLibre는 지도 계산을 별도 작업자(worker)에 맡긴다. 그 파일의 위치를 알려 준다.
setWorkerUrl(workerUrl)

// 확대 정도가 이 값을 넘으면 국내를 시도, 시군구로 나눈다.
const SIDO_ZOOM = 5
const SIGUNGU_ZOOM = 8

function levelOfZoom(zoom: number): MapLevel {
  if (zoom >= SIGUNGU_ZOOM) return 'sigungu'
  if (zoom >= SIDO_ZOOM) return 'sido'
  return 'country'
}

// 검색 결과로 옮겨 갈 때, 장소가 넓을수록 덜 확대한다.
const FOCUS_ZOOM: Record<PlaceLevel, number> = { country: 3.5, sido: 7, sigungu: 9, city: 9 }

/** 지도가 움직여 갈 곳. 같은 장소를 다시 골라도 움직이도록 매번 새 객체로 만든다. */
export interface Focus {
  place: Place
}

const LAND = '#f7f5f0'
const BORDER = '#b3bcc2'

// 외부 지도 서버 없이, 경계 파일 세 개로 배경 지도를 그린다.
// 확대하면 대한민국은 나라 경계 대신 더 자세한 시도·시군구 경계로 바꿔 그린다.
const mapStyle: StyleSpecification = {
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

function createDot(place: MapPlace, selected: boolean, onSelect: (place: MapPlace) => void) {
  const dot = document.createElement('button')
  dot.addEventListener('click', () => onSelect(place))
  // 사건이 많을수록 크게. 제곱근을 써서 큰 수가 지도를 다 덮지 않게 한다.
  const size = Math.min(24 + 8 * Math.sqrt(place.story_count), 72)
  // is_fallback: 더 자세한 위치를 모르는 사건을 모은 원. 속이 빈 모양으로 구분한다.
  dot.className = 'dot'
  dot.classList.toggle('fallback', place.is_fallback)
  dot.classList.toggle('selected', selected)
  dot.style.width = dot.style.height = `${size}px`
  dot.textContent = String(place.story_count)
  const note = place.is_fallback ? ' (더 자세한 위치는 모름)' : ''
  const label = `${place.name}${note} · 사건 ${place.story_count}개`
  dot.title = `${label}\n${place.top_story.title}`
  dot.setAttribute('aria-label', label)
  // 세계를 볼 때는 나라가 많아 이름을 숨기고, 확대하면 원 아래에 보여 준다.
  if (place.place_level !== 'country') {
    const name = document.createElement('span')
    name.textContent = place.name
    dot.append(name)
  }
  return dot
}

interface Props {
  places: MapPlace[]
  selectedId: string | null
  focus: Focus | null
  onLevelChange: (level: MapLevel) => void
  onSelect: (place: MapPlace) => void
}

export default function NewsMap({ places, selectedId, focus, onLevelChange, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)

  // 점을 누르면 늘 최신 onSelect를 부르게 한다. 이것 때문에 점을 다시 찍지는 않는다.
  const handleSelect = useEffectEvent(onSelect)

  // 화면이 처음 나타날 때 지도를 한 번 만든다.
  useEffect(() => {
    const newMap = new MapLibreMap({
      container: containerRef.current!,
      style: mapStyle,
      center: [127, 25],
      zoom: 1.5,
      maxZoom: 12,
      dragRotate: false,
    })
    newMap.touchZoomRotate.disableRotation()
    newMap.addControl(new NavigationControl({ showCompass: false }))
    setMap(newMap)
    return () => newMap.remove()
  }, [])

  // 확대·축소가 끝나면 알맞은 단계를 알려 준다. 단계가 그대로면 React가 다시 그리지 않는다.
  useEffect(() => {
    if (!map) return
    const report = () => onLevelChange(levelOfZoom(map.getZoom()))
    map.on('zoomend', report)
    return () => {
      map.off('zoomend', report)
    }
  }, [map, onLevelChange])

  useEffect(() => {
    if (!map || !focus) return
    const { lng, lat, level } = focus.place
    map.flyTo({ center: [lng, lat], zoom: FOCUS_ZOOM[level] })
  }, [map, focus])

  // 장소 목록이나 고른 장소가 바뀔 때마다 점을 다시 찍는다.
  useEffect(() => {
    if (!map) return
    const markers = places.map((place) =>
      new Marker({ element: createDot(place, place.id === selectedId, (p) => handleSelect(p)) }).setLngLat([place.lng, place.lat]).addTo(map),
    )
    return () => markers.forEach((marker) => marker.remove())
  }, [map, places, selectedId])

  return <div ref={containerRef} className="map" />
}
