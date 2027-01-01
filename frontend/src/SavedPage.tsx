import { useMemo, useState } from 'react'
import type { NewsArticle, NewsLocation } from './api'
import { CATEGORY_NAMES } from './api'
import ArticleCard from './ArticleCard'
import Icon from './Icon'
import Button from './Button'
import { useSession } from './sessionContext'
import Notice from './Notice'

export default function SavedPage({
  onSelect,
  onMap,
}: {
  onSelect: (article: NewsArticle) => void
  onMap: (place: NewsLocation) => void
}) {
  const { user, setAuthOpen, bookmarks, savedLoading, savedError, retrySaved } =
    useSession()
  const [country, setCountry] = useState('')
  const [category, setCategory] = useState('')
  const [q, setQ] = useState('')
  const countries = useMemo(() => {
    const result = new Map<string, string>()
    bookmarks.forEach((article) =>
      article.locations.forEach((place) =>
        result.set(
          place.country_code,
          place.location_kind === 'country'
            ? place.location_name
            : result.get(place.country_code) || place.country_code,
        ),
      ),
    )
    return [...result].sort((a, b) => a[1].localeCompare(b[1], 'ko'))
  }, [bookmarks])
  const articles = useMemo(
    () =>
      bookmarks.filter(
        (article) =>
          (!country ||
            article.locations.some(
              (place) => place.country_code === country,
            )) &&
          (!category || article.category === category) &&
          (!q ||
            `${article.title} ${article.publisher}`
              .toLocaleLowerCase()
              .includes(q.trim().toLocaleLowerCase())),
      ),
    [bookmarks, country, category, q],
  )
  return (
    <section className="collection-page page-width">
      <div className="page-intro">
        <p className="eyebrow">YOUR READING ROOM</p>
        <h1>
          나의 스크랩<span>.</span>
        </h1>
        <p>다시 읽고 싶은 이야기, 나만의 시선으로 모아 두세요.</p>
      </div>
      {!user ? (
        <div className="empty-state signed-out">
          <Icon name="bookmark" size={35} />
          <h2>기억하고 싶은 뉴스를 모으세요</h2>
          <p>로그인하면 저장한 기사를 이곳에서 이어 읽을 수 있습니다.</p>
          <Button primary onClick={() => setAuthOpen(true)}>
            로그인하고 시작하기
            <Icon name="arrow" />
          </Button>
        </div>
      ) : (
        <>
          <div className="collection-toolbar">
            <label className="search-field">
              <Icon name="search" />
              <input
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="저장한 기사 검색"
                aria-label="스크랩 검색"
              />
            </label>
            <select
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              aria-label="스크랩 국가"
            >
              <option value="">모든 국가</option>
              {countries.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="스크랩 카테고리"
            >
              <option value="">모든 카테고리</option>
              {Object.entries(CATEGORY_NAMES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <span className="muted sort-label">최근 저장순</span>
          </div>
          {savedLoading ? (
            <Notice failed={false} retry={retrySaved} />
          ) : savedError ? (
            <Notice failed retry={retrySaved} />
          ) : (
            <>
              <p className="result-count">{articles.length}개의 스크랩</p>
              {articles.length ? (
                <div className="saved-grid">
                  {articles.map((article) => (
                    <div className="saved-item" key={article.id}>
                      <ArticleCard article={article} onSelect={onSelect} />
                      {!!article.locations.length && (
                        <div className="saved-regions">
                          {article.locations.map((place) => (
                            <button
                              key={place.location_id}
                              className="text-button saved-map-link"
                              onClick={() => onMap(place)}
                              aria-label={`${place.location_name} 위치로 이동`}
                            >
                              <Icon name="pin" size={14} />
                              {place.location_name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <h2>
                    {bookmarks.length
                      ? '조건에 맞는 스크랩이 없습니다'
                      : '첫 번째 뉴스를 저장해 보세요'}
                  </h2>
                  <p>
                    {bookmarks.length
                      ? '검색어나 필터를 바꿔보세요.'
                      : '기사의 책갈피 아이콘을 누르면 이곳에 모입니다.'}
                  </p>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
