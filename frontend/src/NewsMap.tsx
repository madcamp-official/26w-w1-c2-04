import { useEffect, useRef, useState } from 'react'
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { MapPlace } from './api'

// MapLibre는 지도 계산을 별도 작업자(worker)에 맡긴다. 그 파일의 위치를 알려 준다.
setWorkerUrl(workerUrl)

// 외부 지도 서버 없이, 나라 경계 파일 하나로 배경 지도를 그린다.
const mapStyle: StyleSpecification = {
  version: 8,
  sources: {
    countries: {
      type: 'geojson',
      data: '/countries.geojson',
      attribution: '경계: Natural Earth',
    },
  },
  layers: [
    { id: 'sea', type: 'background', paint: { 'background-color': '#dbe7ee' } },
    { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': '#f7f5f0' } },
    { id: 'border', type: 'line', source: 'countries', paint: { 'line-color': '#b3bcc2' } },
  ],
}

function createDot(place: MapPlace) {
  const dot = document.createElement('div')
  // 사건이 많을수록 크게. 제곱근을 써서 큰 수가 지도를 다 덮지 않게 한다.
  const size = Math.min(24 + 8 * Math.sqrt(place.story_count), 72)
  dot.className = 'dot'
  dot.style.width = dot.style.height = `${size}px`
  dot.textContent = String(place.story_count)
  dot.title = `${place.full_name} · 사건 ${place.story_count}개\n${place.top_story.title}`
  return dot
}

export default function NewsMap({ places }: { places: MapPlace[] }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)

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

  // 장소 목록이 바뀔 때마다 점을 다시 찍는다.
  useEffect(() => {
    if (!map) return
    const markers = places.map((place) =>
      new Marker({ element: createDot(place) }).setLngLat([place.lng, place.lat]).addTo(map),
    )
    return () => markers.forEach((marker) => marker.remove())
  }, [map, places])

  return <div ref={containerRef} className="map" />
}
