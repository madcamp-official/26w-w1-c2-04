import { useEffect, useState } from 'react'
import { apiPath } from './api'
import type { Article, Place, StoryCountriesData, StoryDetailData } from './api'
import Flag from './Flag'
import { formatTime, placeText } from './format'
import Notice from './Notice'
import ReportForm from './ReportForm'
import { useApi } from './useApi'

interface Props {
  storyId: string
  date: string | null
  onCountries: (countries: Place[]) => void // 지도에 점선으로 이을 나라를 알린다
}

/** 사건 상세. 고른 날짜의 기사를 최신순으로 보여 준다. */
export default function StoryDetail({ storyId, date, onCountries }: Props) {
  const path = apiPath(`/api/stories/${storyId}`, { date })
  const { data, failed, retry } = useApi<StoryDetailData>(path)
  const countries = useApi<StoryCountriesData>(
    apiPath(`/api/stories/${storyId}/countries`, { date }),
  ).data?.items

  useEffect(() => {
    if (countries) onCountries(countries)
    return () => onCountries([]) // 상세를 닫으면 점선도 지운다
  }, [countries, onCountries])

  if (!data) return <Notice failed={failed} retry={retry} />

  const { story } = data
  return (
    <>
      <h3>{story.title}</h3>
      <p className="count">
        {placeText(story)} · 언론사 {story.outlet_count}곳 · 기사 {story.article_count}개
      </p>
      {countries && countries.length > 1 && (
        <p className="countries">
          함께 나온 나라
          {countries.map((country) => (
            <span key={country.id}>
              <Flag placeId={country.id} /> {country.name}
            </span>
          ))}
        </p>
      )}
      {data.articles.length === 0 ? (
        <p className="notice">이 날짜에는 이 사건의 기사가 없습니다.</p>
      ) : (
        <ArticlePage first={data} path={path} />
      )}
    </>
  )
}

/** 기사 목록 한 쪽. 첫 쪽은 상세와 함께 이미 받았으므로 그대로 쓴다. */
function ArticlePage({ first, path }: { first: StoryDetailData; path: string }) {
  const [showNext, setShowNext] = useState(false)
  const { next_cursor } = first.page
  return (
    <>
      <ul className="articles">
        {first.articles.map((article) => (
          <ArticleItem key={article.id} article={article} />
        ))}
      </ul>
      {next_cursor && !showNext && (
        <button className="more" onClick={() => setShowNext(true)}>
          더 보기
        </button>
      )}
      {next_cursor && showNext && <NextArticles path={path} cursor={next_cursor} />}
    </>
  )
}

function NextArticles({ path, cursor }: { path: string; cursor: string }) {
  const { data, failed, retry } = useApi<StoryDetailData>(
    `${path}&cursor=${encodeURIComponent(cursor)}`,
  )
  if (!data) return <Notice failed={failed} retry={retry} />
  return <ArticlePage first={data} path={path} />
}

function ArticleItem({ article }: { article: Article }) {
  const [reporting, setReporting] = useState(false)
  return (
    <li>
      <a href={article.url} target="_blank" rel="noreferrer">
        {article.title}
      </a>
      <span>
        {article.outlet_name} · {formatTime(article.seen_at)} 수집
      </span>
      <button className="link" aria-expanded={reporting} onClick={() => setReporting(!reporting)}>
        {reporting ? '신고 닫기' : '위치 신고'}
      </button>
      {reporting && <ReportForm article={article} />}
    </li>
  )
}
