import { useState } from 'react'
import type { FormEvent } from 'react'
import { apiPath } from './api'
import type { DateCount, DatesData, MapData, MapLevel, MapPlace, StorySummary } from './api'
import { formatDate } from './format'
import type { Focus } from './mapStyle'
import NewsMap from './NewsMap'
import StoryDetail from './StoryDetail'
import StoryList from './StoryList'
import { useApi } from './useApi'

// 옆 칸에 무엇을 보여 줄지. null이면 옆 칸을 닫는다.
type Panel =
  | { type: 'place'; id: string; name: string; mapLevel: MapLevel }
  | { type: 'unplaced' }
  | { type: 'search'; q: string }
  | null

const NO_PLACES: MapPlace[] = []

function dateLabel({ date, story_count, coverage_status }: DateCount) {
  const day = formatDate(date)
  return coverage_status === 'pending' ? `${day} · 수집 전` : `${day} · 사건 ${story_count}개`
}

function mapSummary(map: MapData) {
  if (map.coverage_status === 'pending') return '이 날짜의 뉴스는 아직 모으지 않았습니다.'
  const count = map.places.reduce((sum, place) => sum + place.story_count, 0)
  return `지도에 표시한 사건 ${count}개 (예시 데이터)`
}

function panelTitle(panel: NonNullable<Panel>) {
  if (panel.type === 'place') return panel.name
  return panel.type === 'search' ? `"${panel.q}" 검색 결과` : '장소 미확정'
}

function listPath(panel: NonNullable<Panel>, date: string | null) {
  if (panel.type === 'place') {
    return apiPath(`/api/places/${panel.id}/stories`, { map_level: panel.mapLevel, date })
  }
  if (panel.type === 'search') return apiPath('/api/search', { q: panel.q, date })
  return apiPath('/api/stories/unplaced', { date })
}

export default function App() {
  const [date, setDate] = useState<string | null>(null) // null이면 오늘
  const [level, setLevel] = useState<MapLevel>('country')
  const [panel, setPanel] = useState<Panel>(null)
  const [storyId, setStoryId] = useState<string | null>(null) // 목록 위에 펼친 사건
  const [focus, setFocus] = useState<Focus | null>(null) // 지도가 움직여 갈 곳

  const [globe, setGlobe] = useState(true) // 지구본으로 볼지, 평면 지도로 볼지

  const dates = useApi<DatesData>('/api/dates')
  const map = useApi<MapData>(apiPath('/api/map', { level, date }))

  function toggleGlobe() {
    setGlobe(!globe)
    // 새 지도는 세계 전체에서 다시 시작한다.
    setLevel('country')
    setFocus(null)
    openPanel(null)
  }

  function openPanel(newPanel: Panel) {
    setPanel(newPanel)
    setStoryId(null)
  }

  function openPlace(place: MapPlace) {
    // 원이 그려진 단계를 함께 보내야 원의 숫자와 목록의 사건 수가 같다.
    openPanel({ type: 'place', id: place.id, name: place.name, mapLevel: map.data!.level })
  }

  function openStory(story: StorySummary) {
    setStoryId(story.id)
    // 검색 결과는 지도 어디에 있는지 모르므로 그곳으로 옮겨 준다.
    if (panel?.type === 'search' && story.place) setFocus({ place: story.place })
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const q = String(new FormData(event.currentTarget).get('q')).trim()
    openPanel({ type: 'search', q })
  }

  const path = panel && listPath(panel, date)
  const failed = map.failed || dates.failed

  return (
    <div className="app">
      <header>
        <h1>뉴스 지도</h1>
        {dates.data && (
          <select
            aria-label="날짜"
            value={date ?? dates.data.available_to}
            onChange={(event) => setDate(event.target.value)}
          >
            {[...dates.data.dates].reverse().map((item) => (
              <option key={item.date} value={item.date}>
                {dateLabel(item)}
              </option>
            ))}
          </select>
        )}
        <form role="search" onSubmit={search}>
          <input
            name="q"
            type="search"
            aria-label="기사 제목 검색"
            placeholder="기사 제목 검색"
            required
            maxLength={50}
            pattern=".*\S.*\S.*"
            title="두 글자 이상 입력해 주세요."
          />
          <button>검색</button>
        </form>
        <button onClick={() => openPanel({ type: 'unplaced' })}>장소 미확정</button>
        <button onClick={toggleGlobe}>{globe ? '평면 지도로 보기' : '지구본으로 보기'}</button>
        <p role="status">
          {failed && '뉴스를 불러오지 못했습니다.'}
          {!failed && map.loading && '뉴스를 불러오는 중입니다.'}
          {!failed && !map.loading && map.data && mapSummary(map.data)}
        </p>
        {failed && (
          <button
            onClick={() => {
              if (map.failed) map.retry()
              if (dates.failed) dates.retry()
            }}
          >
            다시 시도
          </button>
        )}
      </header>
      <main>
        <NewsMap
          key={String(globe)} // 바꿀 때마다 지도를 새로 만든다
          globe={globe}
          places={map.data?.places ?? NO_PLACES}
          selectedId={panel?.type === 'place' ? panel.id : null}
          focus={focus}
          onLevelChange={setLevel}
          onSelect={openPlace}
        />
        {panel && path && (
          <aside aria-label="사건">
            <div className="panel-head">
              {storyId && <button onClick={() => setStoryId(null)}>← 목록</button>}
              <h2>{panelTitle(panel)}</h2>
              <button aria-label="닫기" onClick={() => openPanel(null)}>
                ✕
              </button>
            </div>
            {/* key가 바뀌면 React가 새로 만들어, 이전 목록이나 "더 보기" 상태가 남지 않는다. */}
            {storyId && <StoryDetail key={`${storyId} ${date}`} storyId={storyId} date={date} />}
            {/* 상세를 보는 동안 목록은 숨기기만 해서, 돌아왔을 때 그대로 있다. */}
            <div hidden={storyId !== null}>
              <StoryList
                key={path}
                path={path}
                emptyText="이 날짜에는 해당하는 사건이 없습니다."
                onSelect={openStory}
              />
            </div>
          </aside>
        )}
      </main>
    </div>
  )
}
