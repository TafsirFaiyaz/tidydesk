import type { JSX } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Archive,
  BookOpen,
  Box,
  Code2,
  Database,
  FileText,
  Folder,
  Hammer,
  Hourglass,
  Image,
  Layers,
  Link2,
  Music,
  Package,
  Presentation,
  Sheet,
  Sparkles,
  Type,
  Video
} from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  image: Image,
  'file-text': FileText,
  sheet: Sheet,
  presentation: Presentation,
  archive: Archive,
  package: Package,
  music: Music,
  video: Video,
  code: Code2,
  database: Database,
  book: BookOpen,
  type: Type,
  link: Link2,
  hourglass: Hourglass,
  hammer: Hammer,
  layers: Layers,
  folder: Folder,
  sparkles: Sparkles,
  box: Box
}

export const ICON_CHOICES = [
  'folder',
  'image',
  'file-text',
  'sheet',
  'presentation',
  'archive',
  'package',
  'music',
  'video',
  'code',
  'database',
  'book',
  'type',
  'link',
  'hourglass',
  'hammer',
  'layers',
  'box',
  'sparkles'
] as const

export const COLOR_CHOICES = [
  '#34d399',
  '#4ade80',
  '#22d3ee',
  '#60a5fa',
  '#818cf8',
  '#c084fc',
  '#f472b6',
  '#fb7185',
  '#fbbf24',
  '#f59e0b',
  '#f97316',
  '#94a3b8'
] as const

export function CategoryIcon({
  icon,
  color,
  size = 18,
  className
}: {
  icon?: string | null
  color?: string
  size?: number
  className?: string
}): JSX.Element {
  const Icon = ICONS[icon ?? 'folder'] ?? Folder
  return <Icon size={size} color={color} className={className} strokeWidth={1.9} aria-hidden />
}
