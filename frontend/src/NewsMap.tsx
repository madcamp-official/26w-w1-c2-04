import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import type { MapLevel, MapPlace } from './api'
import { createDot, createPin } from './dot'
import { FOCUS_ZOOM, globeStyle, levelOfZoom, mapStyle } from './mapStyle'
import type { Focus } from './mapStyle'
import { addStars } from './stars'
import { showDayNight } from './sun'

interface Props {
  globe: boolean // 지구본이면 true, 평면 지도면 false
  places: MapPlace[]
  selectedId: string | null
  focus: Focus | null
  onLevelChange: (level: MapLevel) => void
  onSelect: (place: MapPlace) => void
}

export default function NewsMap({ globe, places, selectedId, focus, onLevelChange, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)

  // 점을 누르면 늘 최신 onSelect를 부르게 한다. 이것 때문에 점을 다시 찍지는 않는다.
  const handleSelect = useEffectEvent(onSelect)

  // 화면이 처음 나타날 때 지도를 한 번 만든다.
  useEffect(() => {
    const newMap = new MapLibreMap({
      container: containerRef.current!,
      style: globe ? globeStyle : mapStyle,
      center: [127, 25],
      zoom: globe ? 2.3 : 1.5,
      maxZoom: 12,
      dragRotate: false,
      maxPitch: 0, // 지도가 기울지 않게 한다
    })
    newMap.touchZoomRotate.disableRotation()
    newMap.addControl(new NavigationControl({ showCompass: false }))
    newMap.on('style.load', () => setMap(newMap)) // 배경 지도를 읽은 뒤에 핀을 꽂는다
    return () => newMap.remove()
  }, [globe])

  // 낮과 밤은 1분마다 다시 그린다.
  useEffect(() => {
    if (!map) return
    showDayNight(map)
    const timer = setInterval(() => showDayNight(map), 60_000)
    return () => clearInterval(timer)
  }, [map])

  useEffect(() => {
    if (map && globe) return addStars(map)
  }, [map, globe])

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
    map.setGlobalStateProperty('pinned', places.flatMap((place) => [place.id, place.name]))
    // 남쪽 점을 나중에 찍어, 겹치면 앞에 보이게 한다.
    const sorted = [...places].sort((a, b) => b.lat - a.lat)
    const markers = sorted.map((place) => {
      const dot = createDot(place, place.id === selectedId, (p) => handleSelect(p))
      const marker = globe
        ? new Marker({ element: createPin(dot), anchor: 'bottom' })
        : new Marker({ element: dot })
      return marker.setLngLat([place.lng, place.lat]).addTo(map)
    })
    return () => markers.forEach((marker) => marker.remove())
  }, [map, globe, places, selectedId])

  return <div ref={containerRef} className={globe ? 'map globe' : 'map'} />
}
