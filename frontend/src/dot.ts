import type { MapPlace } from './api'

/** 사건 수를 적은 동그란 단추. 평면 지도에서는 원, 지구본에서는 핀이 된다. */
export function createDot(place: MapPlace, selected: boolean, onSelect: (place: MapPlace) => void) {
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

/** 지구본에 띄우는 핀. 모양과 움직임은 index.css의 .pin이 정한다. */
export function createPin(dot: HTMLElement) {
  const pin = document.createElement('div')
  pin.className = 'pin'
  pin.append(dot)
  // 이름은 단추 밖으로 꺼내, 핀이 움직여도 땅에 가만히 있게 한다.
  const name = dot.querySelector('span')
  if (name) pin.append(name)
  return pin
}
