import { CATEGORY_NAMES } from './api'
import type { Category, NewsArticle } from './api'

export function categoryName(value: string | null) {
  return value ? CATEGORY_NAMES[value as Category] || value : '뉴스'
}
const OUTLETS: Record<string, string> = {
  'yna.co.kr': '연합뉴스',
  'yonhapnews.co.kr': '연합뉴스',
  'donga.com': '동아일보',
  'chosun.com': '조선일보',
  'joongang.co.kr': '중앙일보',
  'hani.co.kr': '한겨레',
  'khan.co.kr': '경향신문',
  'segye.com': '세계일보',
  'news.kbs.co.kr': 'KBS',
  'imnews.imbc.com': 'MBC',
  'news.sbs.co.kr': 'SBS',
  'ytn.co.kr': 'YTN',
  'bbc.com': 'BBC',
  'bbc.co.uk': 'BBC',
  'reuters.com': 'Reuters',
}
export function outletName(article: NewsArticle) {
  return OUTLETS[article.publisher.replace(/^www\./, '')] || article.publisher
}
export function articleTime(article: NewsArticle) {
  if (!article.published_at) return null
  return `${new Date(article.published_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' })} 발행`
}
