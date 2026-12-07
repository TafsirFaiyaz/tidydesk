import { useEffect } from 'react'
import type { JSX, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, Inbox, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export function Toggle({
  checked,
  onChange,
  disabled,
  label
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  label?: string
}): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`toggle ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  )
}

export function Badge({
  tone = 'neutral',
  children,
  className = ''
}: {
  tone?: 'neutral' | 'green' | 'blue' | 'amber' | 'red' | 'violet' | 'outline'
  children: ReactNode
  className?: string
}): JSX.Element {
  return <span className={`badge badge-${tone} ${className}`}>{children}</span>
}

export function Spinner({ size = 16 }: { size?: number }): JSX.Element {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="Loading" />
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 520
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  width?: number
}): JSX.Element | null {
  useEffect(() => {
    if (!open) return
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: width }} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </div>
    </div>,
    document.body
  )
}

export function ScoreRing({
  score,
  label,
  tone,
  size = 96
}: {
  score: number
  label: string
  tone: 'good' | 'ok' | 'warn' | 'bad'
  size?: number
}): JSX.Element {
  const radius = (size - 12) / 2
  const circumference = 2 * Math.PI * radius
  const dash = (Math.min(100, Math.max(0, score)) / 100) * circumference
  return (
    <div className={`score-ring tone-${tone}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="score-track" cx={size / 2} cy={size / 2} r={radius} />
        <circle
          className="score-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeDasharray={`${dash} ${circumference}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="score-center">
        <strong>{score}</strong>
        <span>{label}</span>
      </div>
    </div>
  )
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action
}: {
  icon?: LucideIcon
  title: string
  description: string
  action?: ReactNode
}): JSX.Element {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={28} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled
}: {
  value: T
  options: { value: T; label: string; icon?: LucideIcon }[]
  onChange: (next: T) => void
  disabled?: boolean
}): JSX.Element {
  return (
    <div className={`segmented ${disabled ? 'is-disabled' : ''}`} role="group">
      {options.map((option) => {
        const Icon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            className={value === option.value ? 'is-active' : ''}
            onClick={() => onChange(option.value)}
            disabled={disabled}
          >
            {Icon ? <Icon size={14} /> : null}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function StepCheck({ done }: { done: boolean }): JSX.Element {
  return (
    <span className={`step-check ${done ? 'is-done' : ''}`}>
      {done ? <Check size={12} /> : <AlertTriangle size={12} />}
    </span>
  )
}
