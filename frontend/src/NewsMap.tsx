import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import type { GeoJSONSource } from 'maplibre-gl'
import type { MapLevel, MapPlace, Place } from './api'
import { createDot, createPin } from './dot'
import { linkShapes, middleOf } from './links'
import { FOCUS_ZOOM, globeStyle, levelOfZoom, mapStyle } from './mapStyle'
import type { Focus } from './mapStyle'
import { addSky } from './sky'
import { startDayNight } from './sun'

interface Props {
  globe: boolean // 지구본이면 true, 평면 지도면 false
  places: MapPlace[]
  selectedId: string | null
  focus: Focus | null
  linked: Place[] // 점선으로 이을 나라들
  onLevelChange: (level: MapLevel) => void
  onSelect: (place: MapPlace) => void
}

const startZoom = (globe: boolean) => (globe ? 2.3 : 1.5)

export default function NewsMap({ globe, places, selectedId, focus, linked, onLevelChange, onSelect }: Props) {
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
      zoom: startZoom(globe),
      maxZoom: 12,
      dragRotate: false,
      maxPitch: 0, // 지도가 기울지 않게 한다
    })
    newMap.touchZoomRotate.disableRotation()
    newMap.addControl(new NavigationControl({ showCompass: false }))
    newMap.on('style.load', () => setMap(newMap)) // 배경 지도를 읽은 뒤에 핀을 꽂는다
    return () => newMap.remove()
  }, [globe])

  useEffect(() => {
    if (map) return startDayNight(map)
  }, [map])

  useEffect(() => {
    if (map && globe) return addSky(map)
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

  // 함께 나온 나라를 점선으로 잇고, 한눈에 보이도록 그 가운데로 옮긴다.
  useEffect(() => {
    if (!map) return
    map.getSource<GeoJSONSource>('links')?.setData(linkShapes(linked))
    // 국내를 자세히 보던 중이면 지도를 옮기지 않는다.
    if (linked.length > 1 && levelOfZoom(map.getZoom()) === 'country') {
      map.flyTo({ center: middleOf(linked), zoom: startZoom(globe) })
    }
  }, [map, globe, linked])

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
