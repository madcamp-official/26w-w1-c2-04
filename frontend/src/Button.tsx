import type { ButtonHTMLAttributes } from 'react'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  primary?: boolean
  full?: boolean
}

/** 폼 밖에서는 실수로 제출되지 않도록 기본 동작을 일반 버튼으로 둔다. */
export default function Button({
  primary = false,
  full = false,
  className = '',
  type = 'button',
  ...props
}: Props) {
  return (
    <button
      {...props}
      type={type}
      className={`button ${primary ? 'primary' : ''} ${full ? 'full' : ''} ${className}`}
    />
  )
}
