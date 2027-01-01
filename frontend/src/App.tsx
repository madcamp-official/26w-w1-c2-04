import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { apiPath, CATEGORY_NAMES } from './api'
import type {
  Category,
  CountryLinksData,
  DatesData,
  MapData,
  MapLevel,
  MapPlace,
  NewsArticle,
  NewsLocation,
  Place,
} from './api'
import Header from './Header'
import type { View } from './Header'
import Home, { HomeHero } from './Home'
import Icon from './Icon'
import AuthModal from './AuthModal'
import { useSession } from './sessionContext'
import SavedPage from './SavedPage'
import NewsFeed, { SearchFeed } from './NewsFeed'
import ArticleDetail from './ArticleDetail'
import SidePanel from './SidePanel'
import NewsMap from './NewsMap'
import CategoryTabs from './CategoryTabs'
import DateTabs from './DateTabs'
import Notice from './Notice'
import LocationSearch from './LocationSearch'
import { formatDate } from './format'
import type { Focus } from './mapStyle'
import { useApi } from './useApi'

type Panel = { type: 'all' | 'unplaced' } | { type: 'place'; place: MapPlace }
const NO_PLACES: MapPlace[] = []
const NO_LINKS: CountryLinksData['items'] = []
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(
    new Date(),
  )
function currentView(): View {
  const hash = location.hash.slice(1)
  return ['map', 'saved', 'search'].includes(hash) ? (hash as View) : 'home'
}

export default function App() {
  const { user, authOpen, setAuthOpen } = useSession()
  const [view, setView] = useState<View>(currentView)
  const [editionDate] = useState(() => new Date())
  const [date, setDate] = useState(today)
  const [category, setCategory] = useState<Category | null>(null)
  const [level, setLevel] = useState<MapLevel>('country')
  const [panel, setPanel] = useState<Panel | null>(null)
  const [article, setArticle] = useState<NewsArticle | null>(null)
  const [globe, setGlobe] = useState(true)
  const [night, setNight] = useState(true)
  const [focus, setFocus] = useState<Focus | null>(null)
  const [linked, setLinked] = useState<Place[]>([])
  const [query, setQuery] = useState('')
  const inWorld = view === 'home' || view === 'map'
  const selectedDate = view === 'home' ? today() : date
  const selectedCategory = view === 'home' ? null : category
  const dates = useApi<DatesData>('/api/dates')
  const map = useApi<MapData>(
    inWorld
      ? apiPath('/api/map', {
          level: view === 'home' ? 'country' : level,
          date: selectedDate,
          category: selectedCategory,
        })
      : null,
  )
  const links = useApi<CountryLinksData>(
    view === 'map' && level === 'country'
      ? apiPath('/api/links', { date, category })
      : null,
  )
  const onCountries = useCallback((places: Place[]) => setLinked(places), [])
  useEffect(() => {
    const change = () => {
      setView(currentView())
      setPanel(null)
      setArticle(null)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    if (view === 'saved' && !user) setAuthOpen(true)
  }, [view, user, setAuthOpen])
  function navigate(next: View) {
    if (view !== next) {
      setPanel(null)
      setArticle(null)
      setLinked([])
    }
    setView(next)
    history.replaceState(null, '', `#${next}`)
    if (next === 'saved' && !user) setAuthOpen(true)
  }
  function openPlace(place: MapPlace) {
    if (view !== 'map') {
      setDate(today())
      setCategory(null)
      navigate('map')
    }
    setPanel({ type: 'place', place })
    setArticle(null)
    setFocus({
      place: {
        id: place.id,
        name: place.name,
        level: place.place_level,
        country_code: place.id.slice(0, 2),
        lat: place.lat,
        lng: place.lng,
      },
    })
  }
  function changeDate(next: string) {
    setDate(next)
    setArticle(null)
  }
  function changeCategory(next: Category | null) {
    setCategory(next)
    setArticle(null)
  }
  function showOnMap(place: NewsLocation) {
    navigate('map')
    setArticle(null)
    setCategory(null)
    const mappedLevel =
      place.location_kind === 'admin1'
        ? 'sido'
        : place.location_kind === 'admin2'
          ? 'sigungu'
          : place.location_kind === 'city'
            ? 'city'
            : 'country'
    setFocus({
      place: {
        id: place.location_id,
        name: place.location_name,
        country_code: place.country_code,
        level: mappedLevel,
        lat: place.latitude,
        lng: place.longitude,
      },
    })
    setPanel({
      type: 'place',
      place: {
        id: place.location_id,
        name: place.location_name,
        place_level: mappedLevel,
        lat: place.latitude,
        lng: place.longitude,
        story_count: 0,
        article_count: 0,
        is_fallback: false,
        top_story: { id: '', title: '' },
      },
    })
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const q = String(new FormData(event.currentTarget).get('q')).trim()
    if (q.length >= 2) setQuery(q)
  }
  const title =
    panel?.type === 'place'
      ? panel.place.name
      : panel?.type === 'unplaced'
        ? '미분류 뉴스'
        : '최신 뉴스'
  const feedPath = apiPath('/api/news', {
    date: selectedDate,
    category: selectedCategory,
    location_id: panel?.type === 'place' ? panel.place.id : null,
    place_status: panel?.type === 'unplaced' ? 'unresolved' : null,
  })
  const closePanel = useCallback(() => {
    setPanel(null)
    setArticle(null)
    setLinked([])
  }, [])
  const detail = article !== null
  return (
    <div className={`app view-${view}`}>
      <a className="skip-link" href="#main-content">
        본문으로 바로가기
      </a>
      <Header view={view} navigate={navigate} />
      <main id="main-content">
        {inWorld && (
          <section
            className={`world-stage ${view === 'home' ? 'hero-stage' : 'explore-stage'}`}
            aria-label={
              view === 'home' ? '오늘의 세계 지구본' : '뉴스 지도 탐색'
            }
          >
            {view === 'home' && (
              <>
                <div className="edition-line page-width">
                  <time>
                    {editionDate.toLocaleDateString('ko-KR', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      weekday: 'long',
                      timeZone: 'Asia/Seoul',
                    })}
                  </time>
                  <span>
                    <i className="live-dot" />
                    WORLD, IN FOCUS
                  </span>
                </div>
                <HomeHero explore={() => navigate('map')} />
              </>
            )}
            <div className="canvas-region">
              <NewsMap
                key={String(globe)}
                globe={view === 'home' ? true : globe}
                night={view === 'home' ? true : night}
                places={map.data?.places || NO_PLACES}
                selectedId={panel?.type === 'place' ? panel.place.id : null}
                focus={focus}
                links={
                  view === 'map' ? links.data?.items || NO_LINKS : NO_LINKS
                }
                linked={linked}
                onLevelChange={setLevel}
                onSelect={openPlace}
              />
            </div>
            {view === 'home' ? (
              <div className="globe-caption">
                <span className="live-dot" />
                LIVE EARTH<span>실시간 낮과 밤</span>
              </div>
            ) : (
              <>
                <div className="map-toolbar">
                  <div className="map-controls">
                    <div
                      className="segmented"
                      role="group"
                      aria-label="지도 표시 방식"
                    >
                      <button
                        aria-pressed={globe}
                        onClick={() => {
                          setGlobe(true)
                          setLevel('country')
                        }}
                      >
                        <Icon name="globe" />
                        지구본
                      </button>
                      <button
                        aria-pressed={!globe}
                        onClick={() => {
                          setGlobe(false)
                          setLevel('country')
                        }}
                      >
                        <Icon name="map" />
                        평면 지도
                      </button>
                    </div>
                    <button
                      className="night-control"
                      role="switch"
                      aria-checked={night}
                      onClick={() => setNight(!night)}
                    >
                      <Icon name="sun" />
                      <span>실시간 낮·밤</span>
                      <i />
                    </button>
                  </div>
                  <CategoryTabs selected={category} onSelect={changeCategory} />
                </div>
                <div className="map-location">
                  <LocationSearch
                    onSelect={(place) => {
                      setFocus({ place })
                      setPanel({
                        type: 'place',
                        place: {
                          id: place.id,
                          name: place.name,
                          place_level: place.level,
                          lat: place.lat,
                          lng: place.lng,
                          story_count: 0,
                          article_count: 0,
                          is_fallback: false,
                          top_story: { id: '', title: '' },
                        },
                      })
                      setArticle(null)
                    }}
                  />
                </div>
                <div className="map-context">
                  <span className="eyebrow">THE WORLD IN STORIES</span>
                  <h1>
                    {panel?.type === 'place'
                      ? panel.place.name
                      : '세상의 소식을 탐색하세요'}
                  </h1>
                  <p>
                    {formatDate(date)}
                    <span>·</span>
                    {level === 'country'
                      ? '국가별 보기'
                      : level === 'sido'
                        ? '시·도별 보기'
                        : '시·군·구별 보기'}
                  </p>
                </div>
                <div className="map-list-actions">
                  <button
                    className="button"
                    onClick={() => {
                      setPanel({ type: 'all' })
                      setArticle(null)
                    }}
                  >
                    최신 뉴스
                    <Icon name="arrow" size={15} />
                  </button>
                  <button
                    className="button"
                    onClick={() => {
                      setPanel({ type: 'unplaced' })
                      setArticle(null)
                    }}
                  >
                    미분류 뉴스
                  </button>
                </div>
                {map.failed && (
                  <div className="map-error">
                    <Notice failed retry={map.retry} />
                  </div>
                )}
                {map.loading && (
                  <div className="map-loading" role="status">
                    지도를 업데이트하고 있습니다…
                  </div>
                )}
                {dates.data && (
                  <DateTabs
                    dates={dates.data.dates}
                    selected={date}
                    onSelect={changeDate}
                  />
                )}
              </>
            )}
          </section>
        )}
        {view === 'home' && (
          <Home
            date={today()}
            places={map.data?.places || NO_PLACES}
            mapLoading={map.loading}
            mapFailed={map.failed}
            retryMap={map.retry}
            onSelect={setArticle}
            onPlace={openPlace}
            explore={() => navigate('map')}
          />
        )}
        {view === 'saved' && (
          <SavedPage onSelect={setArticle} onMap={showOnMap} />
        )}
        {view === 'search' && (
          <section className="search-page page-width">
            <div className="page-intro">
              <p className="eyebrow">FIND YOUR PERSPECTIVE</p>
              <h1>
                궁금한 세상을 검색하세요<span>.</span>
              </h1>
              <p>뉴스 속 키워드로 새로운 이야기를 발견하세요.</p>
            </div>
            <form className="large-search" role="search" onSubmit={search}>
              <Icon name="search" size={24} />
              <input
                name="q"
                type="search"
                required
                minLength={2}
                maxLength={50}
                placeholder="어떤 소식이 궁금하세요?"
                aria-label="기사 제목 검색"
              />
              <button className="button primary">
                검색
                <Icon name="arrow" />
              </button>
            </form>
            <div className="search-filters">
              <label>
                조회 날짜
                <input
                  type="date"
                  value={date}
                  min={dates.data?.available_from}
                  max={dates.data?.available_to || today()}
                  onChange={(event) => {
                    if (event.target.value) changeDate(event.target.value)
                  }}
                />
              </label>
              <CategoryTabs selected={category} onSelect={changeCategory} />
            </div>
            {query ? (
              <SearchFeed
                key={`${query} ${date} ${category}`}
                q={query}
                date={date}
                category={category}
                onSelect={setArticle}
              />
            ) : (
              <div className="empty-state search-empty">
                <Icon name="search" size={34} />
                <h2>세상의 이야기는 연결되어 있습니다</h2>
                <p>
                  두 글자 이상의 키워드를 입력해 최근 7일의 뉴스를 찾아보세요.
                </p>
              </div>
            )}
          </section>
        )}
      </main>
      {(panel || article) && (
        <SidePanel
          title={title}
          detail={detail}
          onClose={closePanel}
          onBack={() => setArticle(null)}
          filters={
            view === 'map' && (
              <>
                <span>{formatDate(date)}</span>
                <select
                  value={category || ''}
                  aria-label="패널 카테고리"
                  onChange={(event) =>
                    changeCategory((event.target.value as Category) || null)
                  }
                >
                  <option value="">모든 카테고리</option>
                  {Object.entries(CATEGORY_NAMES).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </>
            )
          }
        >
          <div className="panel-scroll" hidden={detail}>
            {panel && (
              <NewsFeed key={feedPath} path={feedPath} onSelect={setArticle} />
            )}
          </div>
          {article && (
            <div className="panel-scroll detail-scroll" key={article.id}>
              <ArticleDetail
                article={article}
                date={selectedDate}
                onMap={showOnMap}
                onCountries={onCountries}
              />
            </div>
          )}
        </SidePanel>
      )}
      {authOpen && <AuthModal />}
    </div>
  )
}
