import type { FolderStats } from '@shared/types'

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB']

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const exp = Math.min(BYTE_UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** exp
  const digits = value >= 100 || exp === 0 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${BYTE_UNITS[exp]}`
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value)
}

export function formatPercent(part: number, total: number): string {
  if (!total) return '0%'
  return `${Math.round((part / total) * 100)}%`
}

export function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(timestamp)
}

export function formatTimeWithSeconds(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit'
  }).format(timestamp)
}

export function dayLabel(timestamp: number): string {
  const now = new Date()
  const date = new Date(timestamp)
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const entry = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const diff = Math.round((start - entry) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  if (diff > 1 && diff < 7) {
    return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date)
  }
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' }).format(date)
}

export function sessionLabel(timestamp: number): string {
  return `${dayLabel(timestamp)} ${formatTime(timestamp)}`
}

export function relativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d ago`
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(timestamp)
}

export function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 5) return 'Working late'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function compactPath(path: string, home?: string): string {
  if (!path) return ''
  if (home && path.toLowerCase().startsWith(home.toLowerCase())) {
    return `~${path.slice(home.length)}`
  }
  return path
}

export function baseName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

export function parentName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts.length > 1 ? parts[parts.length - 2] : ''
}

export function extLabel(ext: string): string {
  return ext ? ext.toUpperCase() : 'NO EXT'
}

export function scoreFolder(stats: FolderStats | undefined): { score: number; label: string; tone: 'good' | 'ok' | 'warn' | 'bad' } {
  if (!stats || !stats.exists) return { score: 0, label: 'Not scanned', tone: 'good' }
  const sizeMb = stats.clutterSize / (1024 * 1024)
  const raw = stats.clutterFiles * 0.45 + sizeMb / 18
  const score = Math.max(0, Math.min(100, Math.round(raw)))
  if (score <= 12) return { score, label: 'Spotless', tone: 'good' }
  if (score <= 35) return { score, label: 'A little loose', tone: 'ok' }
  if (score <= 65) return { score, label: 'Cluttered', tone: 'warn' }
  return { score, label: 'Chaos', tone: 'bad' }
}

export function shortenMiddle(text: string, max = 52): string {
  if (text.length <= max) return text
  const side = Math.floor((max - 1) / 2)
  return `${text.slice(0, side)}…${text.slice(-side)}`
}

export const QUARANTINE_HINT = 'Files are moved to a quarantine folder, never deleted.'
