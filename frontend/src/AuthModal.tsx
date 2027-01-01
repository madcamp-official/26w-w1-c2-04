import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { request } from './api'
import type { LoginResult } from './api'
import Icon from './Icon'
import Button from './Button'
import { useSession } from './sessionContext'
import { useApi } from './useApi'

interface GoogleAccounts {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string
        callback: (result: { credential: string }) => void
      }) => void
      renderButton: (
        element: HTMLElement,
        options: Record<string, unknown>,
      ) => void
    }
  }
}
declare global {
  interface Window {
    google?: GoogleAccounts
  }
}
let googleScript: Promise<void> | null = null
function loadGoogle() {
  if (window.google) return Promise.resolve()
  if (!googleScript)
    googleScript = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => {
        googleScript = null
        script.remove()
        reject(new Error('Google 로그인에 연결하지 못했습니다.'))
      }
      document.head.append(script)
    })
  return googleScript
}

export default function AuthModal() {
  const { accept, setAuthOpen } = useSession()
  const [signup, setSignup] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const googleButton = useRef<HTMLDivElement>(null)
  const { data: config } = useApi<{ google_client_id: string | null }>(
    '/api/auth/config',
  )
  useEffect(() => {
    const node = dialog.current!
    const previous = document.activeElement as HTMLElement | null
    node.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [])
  useEffect(() => {
    if (!config?.google_client_id) return
    let active = true
    loadGoogle()
      .then(() => {
        if (!active || !googleButton.current) return
        window.google!.accounts.id.initialize({
          client_id: config.google_client_id!,
          callback: async ({ credential }) => {
            setBusy(true)
            setError('')
            try {
              accept(
                await request<LoginResult>('/api/auth/google', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ id_token: credential }),
                }),
              )
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : 'Google 로그인에 실패했습니다.',
              )
            } finally {
              setBusy(false)
            }
          },
        })
        window.google!.accounts.id.renderButton(googleButton.current, {
          theme: 'outline',
          size: 'large',
          width: Math.min(330, googleButton.current.clientWidth),
          text: 'continue_with',
          locale: 'ko',
        })
      })
      .catch((cause) => {
        if (active) setError(cause.message)
      })
    return () => {
      active = false
    }
  }, [config?.google_client_id, accept])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    if (signup && password.length < 8) {
      setError('비밀번호는 8자 이상 입력해 주세요.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (signup)
        await request('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            password,
            nickname: String(form.get('nickname')).trim(),
          }),
        })
      accept(
        await request<LoginResult>('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        }),
      )
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : '로그인하지 못했습니다.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="auth-modal"
      aria-labelledby="auth-title"
      onCancel={() => setAuthOpen(false)}
      onClick={(event) => {
        if (event.target === dialog.current) {
          const box = dialog.current.getBoundingClientRect()
          if (
            event.clientX < box.left ||
            event.clientX > box.right ||
            event.clientY < box.top ||
            event.clientY > box.bottom
          )
            setAuthOpen(false)
        }
      }}
    >
      <button
        className="icon-button modal-close"
        aria-label="로그인 닫기"
        onClick={() => setAuthOpen(false)}
      >
        <Icon name="close" />
      </button>
      <div className="brand-symbol">
        <Icon name="globe" size={30} />
      </div>
      <p className="eyebrow">YOUR WORLD, CONNECTED</p>
      <h2 id="auth-title">
        {signup ? '세상을 읽는 나만의 공간' : '다시 만나 반가워요'}
      </h2>
      <p className="muted">
        마음에 남는 뉴스를 모으고, 나의 시선을 넓혀 보세요.
      </p>
      <div className="auth-tabs">
        <button
          aria-pressed={!signup}
          onClick={() => {
            setSignup(false)
            setError('')
          }}
        >
          로그인
        </button>
        <button
          aria-pressed={signup}
          onClick={() => {
            setSignup(true)
            setError('')
          }}
        >
          회원가입
        </button>
      </div>
      <form onSubmit={submit}>
        {signup && (
          <label>
            닉네임
            <input
              name="nickname"
              required
              minLength={1}
              maxLength={30}
              autoComplete="nickname"
              placeholder="어떻게 불러 드릴까요?"
            />
          </label>
        )}
        <label>
          이메일
          <input
            autoFocus
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            placeholder="you@example.com"
          />
        </label>
        <label>
          비밀번호
          <input
            name="password"
            type="password"
            required
            minLength={signup ? 8 : 1}
            maxLength={128}
            autoComplete={signup ? 'new-password' : 'current-password'}
            placeholder={
              signup ? '8자 이상 입력해 주세요' : '비밀번호를 입력해 주세요'
            }
          />
        </label>
        <p className="auth-hint">
          로그인 상태는 인증 유효시간 동안 이 기기에 유지됩니다.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button primary full type="submit" disabled={busy}>
          {busy
            ? '확인하고 있습니다…'
            : signup
              ? '가입하고 시작하기'
              : '로그인'}
        </Button>
      </form>
      <div className="or-divider">또는</div>
      {config?.google_client_id ? (
        <div className="google-button" ref={googleButton} />
      ) : (
        <>
          <Button full disabled>
            Google로 계속하기
          </Button>
          <p className="auth-hint">Google 로그인 연결을 준비 중입니다.</p>
        </>
      )}
    </dialog>
  )
}
