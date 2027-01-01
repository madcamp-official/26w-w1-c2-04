import { useState } from 'react'
import type { FormEvent } from 'react'
import { apiPath } from './api'
import type { Category, CountryLink, CountryLinksData, DatesData, MapData, MapLevel, MapPlace, Place, StorySummary } from './api'
import CategoryTabs from './CategoryTabs'
import DateTabs from './DateTabs'
import Flag from './Flag'
import Legend from './Legend'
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
const NO_LINKS: CountryLink[] = []

function mapSummary(map: MapData) {
  if (map.coverage_status === 'pending') return '이 날짜의 뉴스는 아직 모으지 않았습니다.'
  const count = map.places.reduce((sum, place) => sum + place.story_count, 0)
  return `지도에 표시한 사건 ${count}개`
}

function panelTitle(panel: NonNullable<Panel>) {
  if (panel.type === 'place') return panel.name
  return panel.type === 'search' ? `"${panel.q}" 검색 결과` : '장소 미확정'
}

function listPath(panel: NonNullable<Panel>, date: string | null, category: Category | null) {
  if (panel.type === 'place') {
    return apiPath(`/api/places/${panel.id}/stories`, { map_level: panel.mapLevel, date, category })
  }
  if (panel.type === 'search') return apiPath('/api/search', { q: panel.q, date, category })
  return apiPath('/api/stories/unplaced', { date, category })
}

export default function App() {
  const [date, setDate] = useState<string | null>(null) // null이면 오늘
  const [category, setCategory] = useState<Category | null>(null) // null이면 전체
  const [level, setLevel] = useState<MapLevel>('country')
  const [panel, setPanel] = useState<Panel>(null)
  const [storyId, setStoryId] = useState<string | null>(null) // 목록 위에 펼친 사건
  const [linked, setLinked] = useState<Place[]>([]) // 펼친 사건에 함께 나온 나라들
  const [focus, setFocus] = useState<Focus | null>(null) // 지도가 움직여 갈 곳

  const [globe, setGlobe] = useState(true) // 지구본으로 볼지, 평면 지도로 볼지
  const [night, setNight] = useState(true) // 지금의 낮과 밤을 지도에 그릴지

  const dates = useApi<DatesData>('/api/dates')
  const map = useApi<MapData>(apiPath('/api/map', { level, date, category }))

  const links = useApi<CountryLinksData>(apiPath('/api/links', { date, category }))

  function changeMap(newGlobe: boolean) {
    if (newGlobe === globe) return
    setGlobe(newGlobe)
    // 새 지도는 세계 전체에서 다시 시작한다.
    setLevel('country')
    setFocus(null)
    openPanel(null)
  }

  function selectCategory(newCategory: Category | null) {
    setCategory(newCategory)
    setStoryId(null) // 펼친 사건은 닫고 새 분류의 목록을 보여 준다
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

  const path = panel && listPath(panel, date, category)
  const failed = map.failed || dates.failed

  return (
    <div className="app">
      <header>
        <h1>
          <img src="/favicon.svg" alt="" />
          뉴스 지도
        </h1>
        <nav aria-label="보기">
          <button aria-pressed={globe} onClick={() => changeMap(true)}>
            지구본
          </button>
          <button aria-pressed={!globe} onClick={() => changeMap(false)}>
            평면 지도
          </button>
          <button
            aria-pressed={panel?.type === 'unplaced'}
            onClick={() => openPanel({ type: 'unplaced' })}
          >
            장소 미확정
          </button>
        </nav>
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
        <div className="map-area">
          <NewsMap
            key={String(globe)} // 바꿀 때마다 지도를 새로 만든다
            globe={globe}
            night={night}
            places={map.data?.places ?? NO_PLACES}
            selectedId={panel?.type === 'place' ? panel.id : null}
            focus={focus}
            links={(level === 'country' && links.data?.items) || NO_LINKS} // 국내를 볼 때는 숨긴다
            linked={linked}
            onLevelChange={setLevel}
            onSelect={openPlace}
          />
          <div className="map-top">
            <div className="map-box">
              <button className="switch" role="switch" aria-checked={night} onClick={() => setNight(!night)}>
                실시간 낮·밤
              </button>
            </div>
            <CategoryTabs selected={category} onSelect={selectCategory} />
          </div>
          <Legend />
          {dates.data && (
            <DateTabs
              dates={dates.data.dates}
              selected={date ?? dates.data.available_to}
              onSelect={setDate}
            />
          )}
        </div>
        {panel && path && (
          <aside aria-label="사건">
            <div className="panel-head">
              {storyId && <button onClick={() => setStoryId(null)}>← 목록</button>}
              {panel.type === 'place' && <Flag key={panel.id} placeId={panel.id} />}
              <h2>{panelTitle(panel)}</h2>
              <button aria-label="닫기" onClick={() => openPanel(null)}>
                ✕
              </button>
            </div>
            {/* key가 바뀌면 React가 새로 만들어, 이전 목록이나 "더 보기" 상태가 남지 않는다. */}
            {storyId && (
              <StoryDetail
                key={`${storyId} ${date}`}
                storyId={storyId}
                date={date}
                onCountries={setLinked}
              />
            )}
            {/* 상세를 보는 동안 목록은 숨기기만 해서, 돌아왔을 때 그대로 있다. */}
            <div hidden={storyId !== null}>
              <StoryList
                key={path}
                path={path}
                emptyText="이 날짜와 분류에는 해당하는 사건이 없습니다."
                onSelect={openStory}
              />
            </div>
          </aside>
        )}
      </main>
    </div>
  )
}
