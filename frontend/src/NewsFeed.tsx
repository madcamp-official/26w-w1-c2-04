import { useState } from 'react'
import { apiPath } from './api'
import type { ListData, NewsArticle, NewsPage, SearchItem } from './api'
import ArticleCard from './ArticleCard'
import Notice from './Notice'
import { useApi } from './useApi'

export default function NewsFeed({
  path,
  onSelect,
  offset = 0,
}: {
  path: string
  onSelect: (article: NewsArticle) => void
  offset?: number
}) {
  const [more, setMore] = useState(false)
  const { data, failed, retry } = useApi<NewsPage>(
    `${path}&limit=12&offset=${offset}`,
  )
  if (!data) return <Notice failed={failed} retry={retry} />
  if (!data.items.length && !offset)
    return (
      <div className="empty-state">
        <span>아직 조용한 하루네요</span>
        <p>
          선택한 날짜와 필터에 맞는 뉴스가 없습니다.
          <br />
          다른 날짜나 지역을 살펴보세요.
        </p>
      </div>
    )
  return (
    <>
      <div className="feed-list">
        {data.items.map((article) => (
          <ArticleCard key={article.id} article={article} onSelect={onSelect} />
        ))}
      </div>
      {data.has_more && !more && (
        <button className="button full more" onClick={() => setMore(true)}>
          뉴스 더 보기
        </button>
      )}
      {data.has_more && more && (
        <NewsFeed
          path={path}
          onSelect={onSelect}
          offset={offset + data.limit}
        />
      )}
    </>
  )
}

function SearchMatch({
  id,
  onSelect,
}: {
  id: string
  onSelect: (article: NewsArticle) => void
}) {
  const { data, failed, retry } = useApi<NewsArticle>(`/api/news/${id}`)
  return data ? (
    <ArticleCard article={data} onSelect={onSelect} />
  ) : (
    <Notice failed={failed} retry={retry} />
  )
}
export function SearchFeed({
  q,
  date,
  category,
  onSelect,
  cursor,
}: {
  q: string
  date: string | null
  category: string | null
  onSelect: (article: NewsArticle) => void
  cursor?: string
}) {
  const [more, setMore] = useState(false)
  const path = apiPath('/api/search', {
    q,
    date,
    category,
    limit: '8',
    cursor: cursor || null,
  })
  const { data, failed, retry } = useApi<ListData<SearchItem>>(path)
  if (!data) return <Notice failed={failed} retry={retry} />
  if (!data.items.length)
    return (
      <div className="empty-state">
        <span>검색 결과가 없습니다</span>
        <p>다른 검색어나 날짜로 다시 찾아보세요.</p>
      </div>
    )
  return (
    <>
      {!cursor && (
        <p className="result-count">
          검색된 사건 {data.total_count.toLocaleString()}건
        </p>
      )}
      <div className="feed-list">
        {data.items.map((item) => (
          <SearchMatch
            key={item.matched_article_id}
            id={item.matched_article_id}
            onSelect={onSelect}
          />
        ))}
      </div>
      {data.page.has_more && !more && (
        <button className="button full more" onClick={() => setMore(true)}>
          결과 더 보기
        </button>
      )}
      {more && data.page.next_cursor && (
        <SearchFeed
          q={q}
          date={date}
          category={category}
          cursor={data.page.next_cursor}
          onSelect={onSelect}
        />
      )}
    </>
  )
}
