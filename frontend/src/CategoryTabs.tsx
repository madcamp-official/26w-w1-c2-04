import { CATEGORY_NAMES } from './api'
import type { Category } from './api'

interface Props {
  selected: Category | null // null이면 전체
  onSelect: (category: Category | null) => void
}

const CATEGORIES = Object.keys(CATEGORY_NAMES) as Category[]

/** 지도 위에 띄우는 기사 분류 상자 */
export default function CategoryTabs({ selected, onSelect }: Props) {
  return (
    <div className="map-box categories" role="group" aria-label="기사 분류">
      {[null, ...CATEGORIES].map((category) => (
        <button key={category} aria-pressed={category === selected} onClick={() => onSelect(category)}>
          {category ? CATEGORY_NAMES[category] : '전체'}
        </button>
      ))}
    </div>
  )
}
