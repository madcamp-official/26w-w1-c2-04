import type { NewsArticle, MapPlace, NewsPage } from './api'
import ArticleCard from './ArticleCard'
import Flag from './Flag'
import Icon from './Icon'
import Notice from './Notice'
import Button from './Button'
import { useApi } from './useApi'
import { useSession } from './sessionContext'

export function HomeHero({ explore }: { explore: () => void }) {
  return (
    <div className="hero-copy">
      <p className="eyebrow">
        <span className="live-dot" />A NEW PERSPECTIVE ON THE WORLD
      </p>
      <h1>
        오늘의 세계,
        <br />
        <em>하나의 지도</em> 위에서.
      </h1>
      <p className="hero-description">
        지금, 어디에서 무슨 일이 일어나고 있을까요?
        <br />
        국경을 넘어 이어지는 세상의 이야기를 만나보세요.
      </p>
      <Button primary className="explore-button" onClick={explore}>
        뉴스 지도 탐색
        <Icon name="arrow" />
      </Button>
      <div className="hero-footnote">
        <Icon name="sun" size={15} />
        지구 위의 빛과 어둠은 지금 이 순간을 비춥니다.
      </div>
    </div>
  )
}
export default function Home({
  date,
  places,
  mapLoading,
  mapFailed,
  retryMap,
  onSelect,
  onPlace,
  explore,
}: {
  date: string
  places: MapPlace[]
  mapLoading: boolean
  mapFailed: boolean
  retryMap: () => void
  onSelect: (article: NewsArticle) => void
  onPlace: (place: MapPlace) => void
  explore: () => void
}) {
  const { data, failed, retry } = useApi<NewsPage>(
    `/api/news?date=${date}&limit=4`,
  )
  const { user, bookmarks } = useSession()
  const topPlaces = [...places]
    .sort((a, b) => b.story_count - a.story_count)
    .slice(0, 6)
  return (
    <div className="home-content page-width">
      <section className="headlines-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">THE DAILY BRIEF</p>
            <h2>오늘의 세계</h2>
          </div>
          <button className="text-button" onClick={explore}>
            전체 뉴스 탐색
            <Icon name="arrow" size={16} />
          </button>
        </div>
        {!data ? (
          <Notice failed={failed} retry={retry} />
        ) : data.items.length ? (
          <div className="headline-grid">
            {data.items.map((article, index) => (
              <div className="headline-item" key={article.id}>
                <span className="headline-number">0{index + 1}</span>
                <ArticleCard article={article} onSelect={onSelect} compact />
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <p>
              오늘의 뉴스를 준비하고 있습니다. 지도에서 다른 날짜도 살펴보세요.
            </p>
          </div>
        )}
      </section>
      <section className="countries-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">AROUND THE GLOBE</p>
            <h2>세계의 소식이 모이는 곳</h2>
          </div>
        </div>
        <div className="country-strip">
          {topPlaces.map((place) => (
            <button
              key={place.id}
              className="country-tile"
              onClick={() => onPlace(place)}
            >
              <Flag placeId={place.id} />
              <span>
                {place.name}
                <small>사건 {place.story_count.toLocaleString()}건</small>
              </span>
              <Icon name="arrow" size={15} />
            </button>
          ))}
        </div>
        {mapLoading ? (
          <Notice failed={false} retry={retryMap} />
        ) : mapFailed ? (
          <Notice failed retry={retryMap} />
        ) : (
          !topPlaces.length && (
            <p className="muted">표시할 국가별 뉴스가 아직 없습니다.</p>
          )
        )}
      </section>
      {user && (
        <section className="recent-saved">
          <div className="section-heading">
            <div>
              <p className="eyebrow">SAVED FOR LATER</p>
              <h2>{user.nickname}님이 모아 둔 이야기</h2>
            </div>
          </div>
          {bookmarks.length ? (
            <div className="recent-grid">
              {bookmarks.slice(0, 3).map((article) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  onSelect={onSelect}
                  compact
                />
              ))}
            </div>
          ) : (
            <p className="muted">
              마음에 드는 기사의 책갈피를 눌러 나만의 컬렉션을 시작하세요.
            </p>
          )}
        </section>
      )}
      <footer className="site-footer">
        <span className="footer-brand">
          뉴스 지도 <small>NEWS ATLAS</small>
        </span>
        <p>세상을 읽는 새로운 시선.</p>
        <span>모든 기사의 저작권은 각 언론사에 있습니다.</span>
      </footer>
    </div>
  )
}
