import { useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, request } from './api'
import type { Article, PlaceMatch } from './api'
import PlacePicker from './PlacePicker'

const REASONS = {
  wrong_region: '지역이 틀려요',
  no_location: '장소가 없는 기사예요',
  ambiguous: '장소가 여러 곳이라 애매해요',
  other: '기타',
}

/** 위치 오류 신고. 신고해도 지도가 바로 바뀌지는 않고, 팀이 확인한 뒤 반영한다. */
export default function ReportForm({ article }: { article: Article }) {
  const [place, setPlace] = useState<PlaceMatch | null>(null)
  const [status, setStatus] = useState<'writing' | 'sending' | 'done'>('writing')
  const [error, setError] = useState('')

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setStatus('sending')
    setError('')
    try {
      await request('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          article_id: article.id,
          reason_type: form.get('reason_type'),
          reason: form.get('reason'),
          suggested_place_id: place?.place.id ?? null,
        }),
      })
      setStatus('done')
    } catch (cause) {
      // 서버가 이유를 알려 줬으면 그대로, 연결이 끊겼으면 일반 안내를 보여 준다.
      setError(cause instanceof ApiError ? cause.message : '보내지 못했습니다. 다시 시도해 주세요.')
      setStatus('writing')
    }
  }

  if (status === 'done') {
    return <p className="report-done" role="status">신고를 접수했습니다. 확인한 뒤 지도에 반영합니다.</p>
  }
  return (
    <form className="report" onSubmit={send}>
      <label>
        이유
        <select name="reason_type">
          {Object.entries(REASONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        설명
        <textarea
          name="reason"
          rows={3}
          required
          maxLength={500}
          placeholder="무엇이 틀렸는지 적어 주세요."
        />
      </label>
      <PlacePicker value={place} onChange={setPlace} />
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={status === 'sending'}>{status === 'sending' ? '보내는 중' : '신고 보내기'}</button>
    </form>
  )
}
