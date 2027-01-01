import type { MapPlace } from './api'

/** 사건이 있는 곳에서 물결처럼 퍼지는 점과 이름표. 모양과 움직임은 index.css의 .dot이 정한다. */
export function createDot(
  place: MapPlace,
  selected: boolean,
  onSelect: (place: MapPlace) => void,
  pulse = false,
) {
  const dot = document.createElement('button')
  dot.addEventListener('click', () => onSelect(place))
  // 사건이 많을수록 크게. 제곱근을 써서 큰 수가 지도를 다 덮지 않게 한다.
  const size = Math.min(12 + 4 * Math.sqrt(place.story_count), 44)
  dot.className = 'dot'
  dot.classList.toggle('pulse', pulse)
  // is_fallback: 더 자세한 위치를 모르는 사건을 모은 점. 점선으로 구분한다.
  dot.classList.toggle('fallback', place.is_fallback)
  dot.classList.toggle('selected', selected)
  dot.style.width = dot.style.height = `${size}px`
  const note = place.is_fallback ? ' (더 자세한 위치는 모름)' : ''
  const label = `${place.name}${note} · 사건 ${place.story_count}개`
  dot.title = `${label}\n${place.top_story.title}`
  dot.setAttribute('aria-label', label)
  const tag = document.createElement('span')
  tag.textContent = `${place.name} · ${place.story_count}건`
  dot.append(tag)
  return dot
}

/** 이름표가 겹치면 점의 아래로 옮기고, 그래도 겹치면 숨긴다. 숨긴 이름표는 마우스를 올리면 나온다. */
export function hideOverlaps(dots: HTMLElement[]) {
  const shown: DOMRect[] = []
  for (const dot of dots) {
    if (dot.classList.contains('maplibregl-marker-covered')) continue // 지구 뒤쪽에 있는 점
    const fits = (below: boolean) => {
      dot.classList.toggle('below', below)
      const box = dot.querySelector('span')!.getBoundingClientRect()
      const overlaps = shown.some(
        (other) =>
          box.left < other.right &&
          box.right > other.left &&
          box.top < other.bottom &&
          box.bottom > other.top,
      )
      if (!overlaps) shown.push(box)
      return !overlaps
    }
    dot.classList.toggle('crowded', !fits(false) && !fits(true))
  }
}
