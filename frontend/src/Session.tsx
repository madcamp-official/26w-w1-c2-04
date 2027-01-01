import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { SessionContext } from './sessionContext'
import { ApiError, request } from './api'
import type { LoginResult, NewsArticle, NewsPage, User } from './api'

const STORAGE = 'news-map-session'
interface Session {
  token: string
  expires: number
  user: User
}
function restore(): Session | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE) || 'null')
    return value?.expires > Date.now() ? value : null
  } catch {
    return null
  }
}
function useSessionState() {
  const [session, setSession] = useState<Session | null>(restore)
  const [authOpen, setAuthOpen] = useState(false)
  const [bookmarks, setBookmarks] = useState<NewsArticle[]>([])
  const [savedLoading, setSavedLoading] = useState(false)
  const [savedError, setSavedError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const inFlight = useRef(new Set<string>())
  const token = session?.token
  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE)
    setSession(null)
    setBookmarks([])
  }, [])
  const accept = useCallback((result: LoginResult) => {
    const next = {
      token: result.access_token,
      expires: Date.now() + result.expires_in * 1000,
      user: result.user,
    }
    localStorage.setItem(STORAGE, JSON.stringify(next))
    setSession(next)
    setAuthOpen(false)
  }, [])
  useEffect(() => {
    if (!session) return
    const expire = () => {
      localStorage.removeItem(STORAGE)
      setSession(null)
      setBookmarks([])
      setNotice('로그인 시간이 만료되었습니다. 다시 로그인해 주세요.')
    }
    const timer = setTimeout(expire, Math.max(0, session.expires - Date.now()))
    window.addEventListener('session-expired', expire)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('session-expired', expire)
    }
  }, [session])
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    request<User>('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).catch((error) => {
      if (error instanceof ApiError && error.status === 401) logout()
    })
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        setSavedLoading(true)
        setSavedError('')
      }
    })
    async function load() {
      const items: NewsArticle[] = []
      let offset = 0
      while (true) {
        const page = await request<NewsPage>(
          `/api/bookmarks?limit=200&offset=${offset}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          },
        )
        items.push(...page.items)
        if (!page.has_more) break
        offset += page.limit
      }
      if (!controller.signal.aborted) setBookmarks(items)
    }
    load()
      .catch(() => {
        if (!controller.signal.aborted)
          setSavedError('스크랩을 불러오지 못했습니다.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setSavedLoading(false)
      })
    return () => controller.abort()
  }, [token, revision, logout])
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(''), 4500)
      return () => clearTimeout(timer)
    }
  }, [notice])
  async function toggle(article: NewsArticle) {
    if (!session) {
      setAuthOpen(true)
      return
    }
    if (inFlight.current.has(article.id)) return
    inFlight.current.add(article.id)
    setBusy(new Set(inFlight.current))
    const saved = bookmarks.some((item) => item.id === article.id)
    try {
      await request(`/api/bookmarks/${article.id}`, {
        method: saved ? 'DELETE' : 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      })
      setBookmarks((items) =>
        saved
          ? items.filter((item) => item.id !== article.id)
          : [article, ...items],
      )
      setNotice(
        saved ? '스크랩을 삭제했습니다.' : '나의 스크랩에 저장했습니다.',
      )
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '저장하지 못했습니다.')
    } finally {
      inFlight.current.delete(article.id)
      setBusy(new Set(inFlight.current))
    }
  }
  return {
    user: session?.user ?? null,
    authOpen,
    setAuthOpen,
    accept,
    logout,
    bookmarks,
    savedLoading,
    savedError,
    retrySaved: () => setRevision((v) => v + 1),
    toggle,
    busy,
    notice,
  }
}
export type SessionValue = ReturnType<typeof useSessionState>
export function SessionProvider({ children }: { children: ReactNode }) {
  const value = useSessionState()
  return (
    <SessionContext.Provider value={value}>
      {children}
      {value.notice && (
        <div className="toast" role="status">
          {value.notice}
        </div>
      )}
    </SessionContext.Provider>
  )
}
