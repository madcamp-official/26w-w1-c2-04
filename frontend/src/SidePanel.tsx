import { useEffect } from 'react'
import type { ReactNode } from 'react'
import Icon from './Icon'
export default function SidePanel({
  title,
  detail,
  children,
  filters,
  onClose,
  onBack,
}: {
  title: string
  detail: boolean
  children: ReactNode
  filters?: ReactNode
  onClose: () => void
  onBack: () => void
}) {
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]'))
        onClose()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [onClose])
  return (
    <aside className="side-panel" aria-label="뉴스 패널">
      <div className="sheet-handle" />
      <div className="panel-heading">
        <div>
          {detail ? (
            <button className="text-button" onClick={onBack}>
              <Icon name="back" size={16} />
              목록으로
            </button>
          ) : (
            <span className="eyebrow">EXPLORE THE NEWS</span>
          )}
          <h2>{detail ? '기사 읽기' : title}</h2>
        </div>
        <button
          className="icon-button"
          aria-label="뉴스 패널 닫기"
          onClick={onClose}
        >
          <Icon name="close" size={21} />
        </button>
      </div>
      {filters && <div className="panel-filters">{filters}</div>}
      {children}
    </aside>
  )
}
