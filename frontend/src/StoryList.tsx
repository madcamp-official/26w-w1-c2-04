import { useState } from 'react'
import type { ListData, SearchItem, StorySummary } from './api'
import { formatTime, placeText } from './format'
import Notice from './Notice'
import { useApi } from './useApi'

interface Props {
  path: string // cursor를 뺀 목록 주소
  cursor?: string
  emptyText: string
  onSelect: (story: StorySummary) => void
}

/**
 * 사건 목록 한 쪽. "더 보기"를 누르면 자기 아래에 다음 쪽을 하나 더 그린다.
 * 지역 목록, 장소 미확정, 검색이 함께 쓴다.
 */
export default function StoryList({ path, cursor, emptyText, onSelect }: Props) {
  const [showNext, setShowNext] = useState(false)
  const pagePath = cursor ? `${path}&cursor=${encodeURIComponent(cursor)}` : path
  const { data, failed, retry } = useApi<ListData<StorySummary | SearchItem>>(pagePath)

  if (!data) return <Notice failed={failed} retry={retry} />
  if (data.total_count === 0) return <p className="notice">{emptyText}</p>

  const { next_cursor } = data.page
  return (
    <>
      {!cursor && <p className="count">사건 {data.total_count}개</p>}
      <ul className="stories">
        {data.items.map((item) => {
          // 검색 결과는 사건이 story 안에 한 번 더 들어 있다.
          const story = 'story' in item ? item.story : item
          const title = 'story' in item ? item.matched_title : item.title
          return (
            <li key={story.id}>
              <button onClick={() => onSelect(story)}>
                <strong>{title}</strong>
                <span>
                  {placeText(story)} · 언론사 {story.outlet_count}곳 · 기사 {story.article_count}개
                  {story.last_seen_at && ` · ${formatTime(story.last_seen_at)}`}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {next_cursor && !showNext && (
        <button className="more" onClick={() => setShowNext(true)}>
          더 보기
        </button>
      )}
      {next_cursor && showNext && (
        <StoryList path={path} cursor={next_cursor} emptyText={emptyText} onSelect={onSelect} />
      )}
    </>
  )
}
