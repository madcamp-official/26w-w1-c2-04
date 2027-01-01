import Icon from './Icon'
import { useSession } from './sessionContext'
export type View = 'home' | 'map' | 'saved' | 'search'
export default function Header({
  view,
  navigate,
}: {
  view: View
  navigate: (view: View) => void
}) {
  const { user, logout, setAuthOpen } = useSession()
  return (
    <header className="site-header">
      <button
        className="brand"
        onClick={() => navigate('home')}
        aria-label="뉴스 지도 홈"
      >
        <span className="brand-icon">
          <Icon name="globe" size={25} />
        </span>
        <span>
          뉴스 지도<small>NEWS ATLAS</small>
        </span>
      </button>
      <nav aria-label="주 메뉴">
        {(
          [
            ['home', '홈'],
            ['map', '뉴스 지도'],
            ['saved', '스크랩'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            aria-current={view === id ? 'page' : undefined}
            onClick={() => navigate(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="header-actions">
        <button
          className={`search-trigger ${view === 'search' ? 'active' : ''}`}
          onClick={() => navigate('search')}
        >
          <Icon name="search" />
          <span>검색</span>
        </button>
        <span className="header-divider" />
        {user ? (
          <details className="profile">
            <summary>
              <span className="avatar">{user.nickname.slice(0, 1)}</span>
              <span>{user.nickname}</span>
            </summary>
            <div className="profile-menu">
              <strong>{user.nickname}</strong>
              <small>{user.email}</small>
              <button onClick={logout}>
                <Icon name="logout" />
                로그아웃
              </button>
            </div>
          </details>
        ) : (
          <button
            className="button login-button"
            onClick={() => setAuthOpen(true)}
          >
            <Icon name="user" />
            로그인
          </button>
        )}
      </div>
    </header>
  )
}
