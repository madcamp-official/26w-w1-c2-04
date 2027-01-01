import { useEffect, useState } from 'react'
import type {
  Article,
  NewsArticle,
  NewsLocation,
  Place,
  StoryCountriesData,
} from './api'
import { apiPath } from './api'
import { BookmarkButton } from './ArticleCard'
import { articleTime, categoryName, outletName } from './articleFormat'
import Icon from './Icon'
import ReportForm from './ReportForm'
import { useApi } from './useApi'

export default function ArticleDetail({
  article,
  date,
  onMap,
  onCountries,
}: {
  article: NewsArticle
  date: string | null
  onMap: (place: NewsLocation) => void
  onCountries: (places: Place[]) => void
}) {
  const [reporting, setReporting] = useState(false)
  const location =
    article.locations.find(
      (place) => place.location_id === article.primary_location_id,
    ) || article.locations[0]
  const story = article.story_id
    ? BigInt('0x' + article.story_id.replaceAll('-', '')).toString()
    : null
  const { data: countries } = useApi<StoryCountriesData>(
    story ? apiPath(`/api/stories/${story}/countries`, { date }) : null,
  )
  useEffect(() => {
    onCountries(countries?.items || [])
    return () => onCountries([])
  }, [countries, onCountries])
  const reportArticle: Article = {
    id: article.id,
    title: article.title,
    url: article.url,
    outlet_name: article.publisher,
    seen_at: article.observed_at || article.collected_at,
    published_at: article.published_at,
    place_status: location ? 'located' : 'none',
    place: location
      ? {
          id: location.location_id,
          name: location.location_name,
          level:
            location.location_kind === 'admin1'
              ? 'sido'
              : location.location_kind === 'admin2'
                ? 'sigungu'
                : (location.location_kind as 'country' | 'city'),
          country_code: location.country_code,
          lat: location.latitude,
          lng: location.longitude,
        }
      : null,
  }
  return (
    <div className="article-detail">
      <div className="detail-kicker">
        <span className="category">{categoryName(article.category)}</span>
        <BookmarkButton article={article} />
      </div>
      <h2>{article.title}</h2>
      <div className="detail-byline">
        <strong>{outletName(article)}</strong>
        {article.published_at && (
          <time dateTime={article.published_at}>{articleTime(article)}</time>
        )}
      </div>
      {article.image_url && (
        <img
          className="detail-image"
          src={article.image_url}
          alt="기사 관련 이미지"
          referrerPolicy="no-referrer"
          onError={(event) => {
            event.currentTarget.hidden = true
          }}
        />
      )}
      {article.summary && (
        <div className="article-summary">
          <h3>기사 요약</h3>
          <p>{article.summary.replace(/<[^>]+>/g, '')}</p>
        </div>
      )}
      {!!article.locations.length && (
        <section className="related-places">
          <h3>관련 지역</h3>
          <div>
            {article.locations.map((place) => (
              <button
                key={place.location_id}
                onClick={() => onMap(place)}
                aria-label={`${place.location_name} 위치로 이동`}
              >
                <Icon name="pin" size={13} />
                {place.location_name}
              </button>
            ))}
          </div>
        </section>
      )}
      <a
        className="button primary full original-link"
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        원문 기사 보기
        <Icon name="arrow" />
      </a>
      <button
        className="report-trigger"
        aria-expanded={reporting}
        onClick={() => setReporting(!reporting)}
      >
        <Icon name="flag" size={15} />
        {reporting ? '신고 닫기' : '위치 오류 신고'}
      </button>
      {reporting && <ReportForm article={reportArticle} />}
    </div>
  )
}
