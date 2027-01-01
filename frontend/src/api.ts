// 서버와 주고받는 부분. 타입 이름과 필드는 팀 API 명세서 v1.1과 같다.

export type MapLevel = 'country' | 'sido' | 'sigungu'

// 그 날짜의 뉴스를 얼마나 모았는지: 모두 / 일부 / 아직
export type CoverageStatus = 'complete' | 'partial' | 'pending'

export interface MapPlace {
  id: string
  name: string
  full_name: string
  place_level: MapLevel | 'city'
  lat: number
  lng: number
  is_fallback: boolean
  story_count: number
  article_count: number
  top_story: { id: string; title: string }
}

export interface MapData {
  level: MapLevel
  date: string
  from: string
  to: string
  last_updated_at: string | null
  coverage_status: CoverageStatus
  places: MapPlace[]
}

export interface DateCount {
  date: string
  story_count: number
  article_count: number
  coverage_status: CoverageStatus
}

export interface DatesData {
  available_from: string
  available_to: string
  timezone: string
  dates: DateCount[]
}

// 모든 응답은 이 모양으로 감싸져 온다.
type ApiResponse<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: { code: string; message: string } }

async function get<T>(path: string, params: Record<string, string>, signal: AbortSignal) {
  const response = await fetch(`${path}?${new URLSearchParams(params)}`, { signal })
  const body: ApiResponse<T> = await response.json()
  if (!body.success) throw new Error(`${body.error.code}: ${body.error.message}`)
  return body.data
}

/** date는 'YYYY-MM-DD'(한국 시간). null이면 오늘이다. */
export function fetchMap(level: MapLevel, date: string | null, signal: AbortSignal) {
  return get<MapData>('/api/map', date ? { level, date } : { level }, signal)
}

export function fetchDates(signal: AbortSignal) {
  return get<DatesData>('/api/dates', {}, signal)
}
