import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import type { CountryLink, MapLevel, MapPlace, Place } from './api'
import { createDot, hideOverlaps } from './dot'
import { addLinks, viewOf } from './links'
import { FOCUS_ZOOM, globeStyle, levelOfZoom, mapStyle } from './mapStyle'
import type { Focus } from './mapStyle'
import { addSky } from './sky'
import { startDayNight } from './sun'

interface Props {
  globe: boolean // 지구본이면 true, 평면 지도면 false
  night: boolean // 낮과 밤을 보여 줄지
  places: MapPlace[]
  selectedId: string | null
  focus: Focus | null
  links: CountryLink[] // 평소에 이어 둘 나라의 짝
  linked: Place[] // 펼친 사건에 함께 나온 나라들. 있으면 이 나라들만 잇는다
  onLevelChange: (level: MapLevel) => void
  onSelect: (place: MapPlace) => void
}

const startZoom = (globe: boolean) => (globe ? 2.3 : 1.5)

export default function NewsMap(props: Props) {
  const {
    globe,
    night,
    places,
    selectedId,
    focus,
    links,
    linked,
    onLevelChange,
    onSelect,
  } = props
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
      // 작은 화면에서도 처음에는 지구 전체가 들어오도록 시작 배율만 맞춘다.
      zoom:
        startZoom(globe) +
        Math.log2(Math.min(1, containerRef.current!.clientWidth / 760)),
      maxZoom: 12,
      dragRotate: false,
      maxPitch: 0, // 지도가 기울지 않게 한다
    })
    newMap.touchZoomRotate.disableRotation()
    newMap.addControl(
      new NavigationControl({ showCompass: false }),
      'bottom-left',
    )
    newMap.on('style.load', () => setMap(newMap)) // 배경 지도를 읽은 뒤에 점을 찍는다
    return () => newMap.remove()
  }, [globe])

  useEffect(() => {
    if (map) return startDayNight(map)
  }, [map])

  useEffect(() => {
    map?.setLayoutProperty('night', 'visibility', night ? 'visible' : 'none')
  }, [map, night])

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

  // 펼친 사건에 함께 나온 나라를 포물선으로 잇고, 한눈에 보이도록 그곳으로 옮긴다.
  useEffect(() => {
    if (!map || linked.length < 2) return
    // 국내를 자세히 보던 중이면 지도를 옮기지 않는다.
    if (levelOfZoom(map.getZoom()) === 'country') {
      map.flyTo({ center: viewOf(linked), zoom: startZoom(globe) })
    }
    const [first, ...others] = linked
    return addLinks(
      map,
      others.map((other) => ({ places: [first, other], story_count: 1 })),
      globe,
      true,
    )
  }, [map, globe, linked])

  useEffect(() => {
    if (map && linked.length < 2) return addLinks(map, links, globe, false)
  }, [map, globe, links, linked])

  // 장소 목록이나 고른 장소가 바뀔 때마다 점을 다시 찍는다.
  useEffect(() => {
    if (!map) return
    map.setGlobalStateProperty(
      'pinned',
      places.flatMap((place) => [place.id, place.name]),
    )
    // 고른 장소, 사건이 많은 장소 순으로 이름표 자리를 준다.
    const first = (place: MapPlace) =>
      place.id === selectedId ? Infinity : place.story_count
    const sorted = [...places].sort((a, b) => first(b) - first(a))
    const dots = sorted.map((place, index) =>
      createDot(
        place,
        place.id === selectedId,
        (p) => handleSelect(p),
        index < 3 && place.story_count >= 10,
      ),
    )
    const markers = sorted.map(({ lng, lat }, i) =>
      new Marker({ element: dots[i] }).setLngLat([lng, lat]).addTo(map),
    )
    const arrange = () => hideOverlaps(dots)
    arrange()
    map.on('moveend', arrange)
    return () => {
      map.off('moveend', arrange)
      markers.forEach((marker) => marker.remove())
    }
  }, [map, places, selectedId])

  return <div ref={containerRef} className={globe ? 'map globe' : 'map'} />
}
