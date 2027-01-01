import { useEffect, useState } from 'react'
import { apiPath } from './api'
import type { PlaceMatch } from './api'
import Notice from './Notice'
import { useApi } from './useApi'

interface Props {
  value: PlaceMatch | null
  onChange: (place: PlaceMatch | null) => void
}

/** 맞는 장소 고르기(선택). 이름을 입력하면 아래에 후보가 나온다. */
export default function PlacePicker({ value, onChange }: Props) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')

  // 글자를 칠 때마다 요청하지 않도록, 입력을 0.3초 멈추면 찾는다.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300)
    return () => clearTimeout(timer)
  }, [text])

  if (value) {
    return (
      <p className="picked">
        맞는 장소: <strong>{value.display_name}</strong>
        <button type="button" onClick={() => onChange(null)}>
          바꾸기
        </button>
      </p>
    )
  }
  return (
    <div>
      <label>
        맞는 장소 (선택)
        <input
          value={text}
          maxLength={50}
          placeholder="예: 부산 중구"
          onChange={(event) => setText(event.target.value)}
          // 여기서 Enter를 눌러 신고가 보내지지 않게 한다.
          onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
        />
      </label>
      {q && <Candidates q={q} onSelect={onChange} />}
    </div>
  )
}

function Candidates({ q, onSelect }: { q: string; onSelect: (place: PlaceMatch) => void }) {
  const { data, failed, retry } = useApi<{ items: PlaceMatch[] }>(
    apiPath('/api/places', { q, limit: '8' }),
  )
  if (!data) return <Notice failed={failed} retry={retry} />
  if (data.items.length === 0) return <p className="notice">찾는 장소가 없습니다.</p>
  return (
    <ul className="candidates">
      {data.items.map((item) => (
        <li key={item.place.id}>
          <button type="button" onClick={() => onSelect(item)}>
            {item.display_name}
          </button>
        </li>
      ))}
    </ul>
  )
}
