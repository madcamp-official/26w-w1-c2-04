import { useEffect, useState } from 'react'
import { fetchDates, fetchMap } from './api'
import type { DateCount, MapData, MapLevel } from './api'
import NewsMap from './NewsMap'

type Status = 'loading' | 'ready' | 'error'

const NO_PLACES: MapData['places'] = []

function dateLabel({ date, story_count, coverage_status }: DateCount) {
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString('ko-KR', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  })
  return coverage_status === 'pending' ? `${day} · 수집 전` : `${day} · 사건 ${story_count}개`
}

function summary(map: MapData) {
  if (map.coverage_status === 'pending') return '이 날짜의 뉴스는 아직 모으지 않았습니다.'
  const count = map.places.reduce((sum, place) => sum + place.story_count, 0)
  return `지도에 표시한 사건 ${count}개 (예시 데이터)`
}

export default function App() {
  const [date, setDate] = useState<string | null>(null) // null이면 오늘
  const [level, setLevel] = useState<MapLevel>('country')
  const [dates, setDates] = useState<DateCount[]>([])
  const [map, setMap] = useState<MapData | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [attempt, setAttempt] = useState(0)

  // 처음 열 때, 날짜나 지도 단계를 바꿀 때, 다시 시도할 때 데이터를 받는다.
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([fetchDates(controller.signal), fetchMap(level, date, controller.signal)])
      .then(([newDates, newMap]) => {
        setDates(newDates.dates)
        setMap(newMap)
        setStatus('ready')
      })
      .catch(() => {
        // 날짜나 단계를 바꾸며 취소한 이전 요청은 오류로 보지 않는다.
        if (controller.signal.aborted) return
        setMap(null)
        setStatus('error')
      })
    return () => controller.abort()
  }, [date, level, attempt])

  function selectDate(newDate: string) {
    setStatus('loading')
    setDate(newDate)
  }

  function retry() {
    setStatus('loading')
    setAttempt(attempt + 1)
  }

  return (
    <div className="app">
      <header>
        <h1>뉴스 지도</h1>
        {dates.length > 0 && (
          <select
            aria-label="날짜"
            value={date ?? dates[dates.length - 1].date}
            onChange={(event) => selectDate(event.target.value)}
          >
            {[...dates].reverse().map((item) => (
              <option key={item.date} value={item.date}>
                {dateLabel(item)}
              </option>
            ))}
          </select>
        )}
        <p role="status">
          {status === 'loading' && '뉴스를 불러오는 중입니다.'}
          {status === 'ready' && map && summary(map)}
          {status === 'error' && '뉴스를 불러오지 못했습니다.'}
        </p>
        {status === 'error' && <button onClick={retry}>다시 시도</button>}
      </header>
      <NewsMap places={map?.places ?? NO_PLACES} onLevelChange={setLevel} />
    </div>
  )
}
