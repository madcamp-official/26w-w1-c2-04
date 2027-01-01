// 서버와 주고받는 부분. 타입 이름과 필드는 팀 API 명세서 v1.1과 같다.

export type MapLevel = 'country' | 'sido' | 'sigungu'
export type PlaceLevel = MapLevel | 'city'
export type PlaceStatus = 'located' | 'none' | 'hold' // 장소 확정 / 장소 없음 / 보류

// 그 날짜의 뉴스를 얼마나 모았는지: 모두 / 일부 / 아직
export type CoverageStatus = 'complete' | 'partial' | 'pending'

// 기사 분류. 이름은 backend/news_categories.py와 같다.
export const CATEGORY_NAMES = {
  politics: '정치',
  economy: '경제',
  society: '사회',
  culture: '문화',
  science_tech: '과학·기술',
  sports: '스포츠',
  other: '기타',
}
export type Category = keyof typeof CATEGORY_NAMES

export interface MapPlace {
  id: string
  name: string
  place_level: PlaceLevel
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

export interface Place {
  id: string
  name: string
  level: PlaceLevel
  country_code: string
  lat: number
  lng: number
}

export interface StorySummary {
  id: string
  title: string
  place_status: PlaceStatus
  place: Place | null
  article_count: number
  outlet_count: number
  first_seen_at: string | null
  last_seen_at: string | null
}

export interface Article {
  id: string
  title: string
  outlet_name: string
  url: string
  seen_at: string
  published_at: string | null
  place_status: PlaceStatus
  place: Place | null
}

export interface PageInfo {
  limit: number
  next_cursor: string | null
  has_more: boolean
}

export interface SearchItem {
  story: StorySummary
  matched_article_id: string
  matched_title: string
}

export interface PlaceMatch {
  place: Place
  display_name: string // 상위 지역을 붙인 이름
  matched_alias: string | null
}

/** 지역 목록, 장소 미확정, 검색은 items의 내용만 다르고 모양이 같다. */
export interface ListData<Item> {
  total_count: number
  items: Item[]
  page: PageInfo
}

export interface StoryDetailData {
  story: StorySummary
  articles: Article[]
  page: PageInfo
}

/** 사건의 기사에 나온 나라들. 대표 장소의 나라가 맨 앞이다. */
export interface StoryCountriesData {
  items: Place[]
}

/** 같은 사건에 함께 나온 두 나라 */
export interface CountryLink {
  places: [Place, Place]
  story_count: number
}

export interface CountryLinksData {
  items: CountryLink[]
}

// 모든 응답은 이 모양으로 감싸져 온다.
type ApiResponse<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: { code: string; message: string } }

/** 서버가 이유를 알려 준 오류. message는 화면에 그대로 보여 줘도 된다. */
export class ApiError extends Error {
  status: number
  constructor(message: string, status = 0) {
    super(message)
    this.status = status
  }
}

export interface NewsLocation {
  location_id: string
  location_name: string
  location_kind: string
  country_code: string
  latitude: number
  longitude: number
}
export interface NewsArticle {
  id: string
  title: string
  publisher: string
  url: string
  category: string | null
  summary: string | null
  image_url: string | null
  published_at: string | null
  observed_at: string | null
  collected_at: string
  locations: NewsLocation[]
  primary_location_id: string | null
  place_status: 'resolved' | 'unresolved'
  story_id: string | null
}
export interface NewsPage {
  items: NewsArticle[]
  limit: number
  offset: number
  has_more: boolean
}
export interface User {
  id: string
  email: string
  nickname: string
  created_at: string
}
export interface LoginResult {
  access_token: string
  expires_in: number
  user: User
}

export async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(path, options)
  if (response.status === 204) return undefined as T
  const body = await response.json().catch(() => null)
  if (body === null)
    throw new ApiError(
      '서버 응답을 읽지 못했습니다. 다시 시도해 주세요.',
      response.status,
    )
  if (!response.ok || body?.success === false) {
    if (
      response.status === 401 &&
      options?.headers &&
      new Headers(options.headers).has('Authorization')
    )
      window.dispatchEvent(new Event('session-expired'))
    const detail = body?.detail
    const message =
      body?.error?.message ||
      (typeof detail === 'string' ? detail : null) ||
      (response.status === 422
        ? '입력한 정보의 형식과 길이를 확인해 주세요.'
        : '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')
    throw new ApiError(message, response.status)
  }
  return (body?.success === true ? (body as ApiResponse<T>).data : body) as T
}

/** 값이 없는 항목은 빼고 주소를 만든다. */
export function apiPath(path: string, params: Record<string, string | null>) {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    if (value !== null) query.set(name, value)
  }
  return `${path}?${query}`
}
