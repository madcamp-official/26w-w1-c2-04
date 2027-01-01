import { useEffect, useState } from 'react'
import { request } from './api'

const cache = new Map<string, { data: unknown; at: number }>()
const pending = new Map<string, Promise<unknown>>()
/** 같은 주소의 동시 요청을 합치고, 화면 전환 때 30초 이내 데이터는 재사용한다. */
export function loadApi<T>(path: string): Promise<T> {
  const saved = cache.get(path)
  if (saved && Date.now() - saved.at < 30_000)
    return Promise.resolve(saved.data as T)
  if (!pending.has(path))
    pending.set(
      path,
      request<T>(path)
        .then((data) => {
          if (cache.size > 120) cache.delete(cache.keys().next().value!)
          cache.set(path, { data, at: Date.now() })
          return data
        })
        .finally(() => pending.delete(path)),
    )
  return pending.get(path) as Promise<T>
}

interface Result<T> {
  key: string
  data: T | null
  failed: boolean
}

/**
 * 주소의 데이터를 받아 온다. 주소가 바뀌면 다시 받는다.
 * 새 데이터를 받는 동안 data에는 직전 데이터가 남아 있어 화면이 깜빡이지 않는다.
 */
export function useApi<T>(path: string | null) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)
  const key = `${attempt} ${path}`

  useEffect(() => {
    if (!path) return
    let active = true
    loadApi<T>(path)
      .then((data) => {
        if (active) setResult({ key, data, failed: false })
      })
      .catch(() => {
        if (active) setResult({ key, data: null, failed: true })
      })
    return () => {
      active = false
    }
  }, [path, key])

  const loading = !!path && result?.key !== key
  return {
    data: path && result?.key === key ? result.data : null,
    loading,
    failed: !!path && !loading && !!result?.failed,
    retry: () => {
      if (path) cache.delete(path)
      setAttempt((value) => value + 1)
    },
  }
}
