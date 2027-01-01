// 서버와 주고받는 부분. 타입 이름과 필드는 API 명세서와 같다.

export type MapLevel = 'country' | 'sido' | 'sigungu'

export interface MapPlace {
  id: string
  name: string
  full_name: string
  place_level: MapLevel | 'city'
  lat: number
  lng: number
  is_broad: boolean
  story_count: number
  article_count: number
  top_story: { id: number; title: string }
}

export interface MapResponse {
  level: MapLevel
  from: string
  to: string
  last_updated_at: string | null
  places: MapPlace[]
}

export async function fetchMap(level: MapLevel, signal: AbortSignal): Promise<MapResponse> {
  const response = await fetch(`/api/map?level=${level}`, { signal })
  if (!response.ok) throw new Error(`지도 요청 실패: ${response.status}`)
  return response.json()
}
