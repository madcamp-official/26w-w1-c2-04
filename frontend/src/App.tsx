import { useEffect, useState } from 'react'
import { fetchMap } from './api'
import type { MapPlace } from './api'
import NewsMap from './NewsMap'

type Status = 'loading' | 'ready' | 'error'

export default function App() {
  const [places, setPlaces] = useState<MapPlace[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchMap('country', controller.signal)
      .then((data) => {
        setPlaces(data.places)
        setStatus('ready')
      })
      .catch(() => {
        // 화면을 떠나며 취소한 요청은 오류로 보지 않는다.
        if (!controller.signal.aborted) setStatus('error')
      })
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setStatus('loading')
    setAttempt(attempt + 1)
  }

  const storyCount = places.reduce((sum, place) => sum + place.story_count, 0)

  return (
    <div className="app">
      <header>
        <h1>뉴스 지도</h1>
        <p role="status">
          {status === 'loading' && '뉴스를 불러오는 중입니다.'}
          {status === 'ready' && `최근 24시간 · 사건 ${storyCount}개 (예시 데이터)`}
          {status === 'error' && '뉴스를 불러오지 못했습니다.'}
        </p>
        {status === 'error' && <button onClick={retry}>다시 시도</button>}
      </header>
      <NewsMap places={places} />
    </div>
  )
}
