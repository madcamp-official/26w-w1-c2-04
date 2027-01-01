import type { StorySummary } from './api'

/** 서버의 UTC 시각을 한국 시간으로 보여 준다. 예: 오후 3:20 */
export function formatTime(time: string) {
  return new Date(time).toLocaleTimeString('ko-KR', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Seoul',
  })
}

/** 'YYYY-MM-DD'를 '1월 1일 (금)'으로 바꾼다. */
export function formatDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('ko-KR', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  })
}

/** 'YYYY-MM-DD'를 '01.01'로 바꾼다. */
export const shortDate = (date: string) => date.slice(5).replace('-', '.')

export function placeText({ place, place_status }: StorySummary) {
  if (place) return place.name
  return place_status === 'hold' ? '장소 보류' : '장소 없음'
}
