import type { DateCount } from './api'
import { formatDate, shortDate } from './format'

interface Props {
  dates: DateCount[] // 오래된 날짜부터
  selected: string
  onSelect: (date: string) => void
}

/** 지도 아래쪽에 띄우는 날짜 상자 */
export default function DateTabs({ dates, selected, onSelect }: Props) {
  return (
    <div className="map-box dates" role="group" aria-label="날짜">
      {dates.map(({ date, story_count, coverage_status }) => (
        <button
          key={date}
          title={formatDate(date)}
          aria-pressed={date === selected}
          onClick={() => onSelect(date)}
        >
          {shortDate(date)}
          <small>{coverage_status === 'pending' ? '수집 전' : `${story_count}건`}</small>
        </button>
      ))}
    </div>
  )
}
