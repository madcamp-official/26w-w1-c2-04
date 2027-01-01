import { categoryName, outletName, articleTime } from './articleFormat'
import type { NewsArticle } from './api'
import Icon from './Icon'
import { useSession } from './sessionContext'

export function BookmarkButton({ article }: { article: NewsArticle }) {
  const { bookmarks, toggle, busy } = useSession()
  const saved = bookmarks.some((item) => item.id === article.id)
  return (
    <button
      className={`icon-button bookmark-button ${saved ? 'is-saved' : ''}`}
      aria-label={saved ? '스크랩 삭제' : '기사 스크랩'}
      aria-pressed={saved}
      disabled={busy.has(article.id)}
      onClick={() => toggle(article)}
    >
      <Icon name="bookmark" />
    </button>
  )
}
export default function ArticleCard({
  article,
  onSelect,
  compact = false,
}: {
  article: NewsArticle
  onSelect: (article: NewsArticle) => void
  compact?: boolean
}) {
  return (
    <article className={`news-card ${compact ? 'compact' : ''}`}>
      <div className="news-card-content">
        <div className="card-top">
          <span className="category">{categoryName(article.category)}</span>
          <BookmarkButton article={article} />
        </div>
        <button className="article-title" onClick={() => onSelect(article)}>
          {article.title}
        </button>
        <div className="article-meta">
          <span>{outletName(article)}</span>
          {article.published_at && (
            <>
              <span className="meta-dot">·</span>
              <time dateTime={article.published_at}>
                {articleTime(article)}
              </time>
            </>
          )}
        </div>
      </div>
      {article.image_url && (
        <button
          className="thumbnail"
          onClick={() => onSelect(article)}
          tabIndex={-1}
          aria-hidden="true"
        >
          <img
            src={article.image_url}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.parentElement!.hidden = true
            }}
          />
        </button>
      )}
    </article>
  )
}
