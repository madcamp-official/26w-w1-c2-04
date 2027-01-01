import { useEffect, useState } from 'react'
import { request } from './api'

interface Result<T> {
  key: string
  data: T | null
  failed: boolean
}

/**
 * 주소의 데이터를 받아 온다. 주소가 바뀌면 다시 받는다.
 * 새 데이터를 받는 동안 data에는 직전 데이터가 남아 있어 화면이 깜빡이지 않는다.
 */
export function useApi<T>(path: string) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)
  const key = `${attempt} ${path}`

  useEffect(() => {
    const controller = new AbortController()
    request<T>(path, { signal: controller.signal })
      .then((data) => setResult({ key, data, failed: false }))
      .catch(() => {
        // 주소가 바뀌어 취소한 이전 요청은 오류로 보지 않는다.
        if (!controller.signal.aborted) setResult({ key, data: null, failed: true })
      })
    return () => controller.abort()
  }, [path, key])

  const loading = result?.key !== key
  return {
    data: result?.data ?? null,
    loading,
    failed: !loading && result.failed,
    retry: () => setAttempt(attempt + 1),
  }
}
