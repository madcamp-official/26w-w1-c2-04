import { useEffect, useState } from 'react'
import type { Place, PlaceMatch } from './api'
import { apiPath } from './api'
import Icon from './Icon'
import { useApi } from './useApi'

export default function LocationSearch({
  onSelect,
}: {
  onSelect: (place: Place) => void
}) {
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q.trim()), 300)
    return () => clearTimeout(timer)
  }, [q])
  const { data, loading, failed, retry } = useApi<{ items: PlaceMatch[] }>(
    open && debounced.length >= 1
      ? apiPath('/api/places', { q: debounced, limit: '6' })
      : null,
  )
  return (
    <div className="location-search">
      <label>
        <Icon name="pin" size={14} />
        <input
          value={q}
          placeholder="국가·도시 찾기"
          aria-label="지도 국가·도시 찾기"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQ(event.target.value)
            setOpen(true)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false)
          }}
        />
      </label>
      {open && debounced && (
        <div className="location-results">
          {loading && <p role="status">지역을 찾고 있습니다…</p>}
          {failed && (
            <button onClick={retry}>
              지역을 불러오지 못했습니다. 다시 시도
            </button>
          )}
          {data && !data.items.length && <p>일치하는 지역이 없습니다.</p>}
          {data?.items.map((match) => (
            <button
              key={match.place.id}
              onClick={() => {
                onSelect(match.place)
                setQ('')
                setDebounced('')
                setOpen(false)
              }}
            >
              <Icon name="pin" size={13} />
              {match.display_name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
