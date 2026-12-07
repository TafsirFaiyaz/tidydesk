import type { Rule } from './types'

/**
 * Default rule set. Partial downloads and build artifacts are intentionally
 * disabled: organizing them is opt-in because it can break active tooling.
 */
export const DEFAULT_RULES: Rule[] = [
  {
    id: 'images',
    name: 'Images',
    extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'tif', 'tiff', 'heic', 'avif'],
    destination: 'Images',
    enabled: true,
    action: 'move',
    color: '#34d399',
    icon: 'image',
    description: 'Photos, screenshots and graphics'
  },
  {
    id: 'documents',
    name: 'Documents',
    extensions: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'md', 'tex', 'bib', 'odt', 'pages'],
    destination: 'Documents',
    enabled: true,
    action: 'move',
    color: '#60a5fa',
    icon: 'file-text',
    description: 'PDFs, text files and word processing'
  },
  {
    id: 'spreadsheets',
    name: 'Spreadsheets',
    extensions: ['xls', 'xlsx', 'csv', 'tsv', 'ods', 'numbers'],
    destination: 'Spreadsheets',
    enabled: true,
    action: 'move',
    color: '#4ade80',
    icon: 'sheet',
    description: 'Sheets, tables and CSV exports'
  },
  {
    id: 'presentations',
    name: 'Presentations',
    extensions: ['ppt', 'pptx', 'odp', 'key'],
    destination: 'Presentations',
    enabled: true,
    action: 'move',
    color: '#fbbf24',
    icon: 'presentation',
    description: 'Slide decks and keynotes'
  },
  {
    id: 'archives',
    name: 'Archives',
    extensions: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'iso'],
    destination: 'Archives',
    enabled: true,
    action: 'move',
    color: '#f472b6',
    icon: 'archive',
    description: 'Compressed files and disk images'
  },
  {
    id: 'installers',
    name: 'Installers',
    extensions: ['exe', 'msi', 'msix', 'msixbundle', 'appx', 'pkg', 'deb', 'rpm'],
    destination: 'Installers',
    enabled: true,
    action: 'move',
    color: '#a78bfa',
    icon: 'package',
    description: 'Setup files and application packages'
  },
  {
    id: 'audio',
    name: 'Audio',
    extensions: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a'],
    destination: 'Audio',
    enabled: true,
    action: 'move',
    color: '#22d3ee',
    icon: 'music',
    description: 'Music, recordings and sound effects'
  },
  {
    id: 'video',
    name: 'Video',
    extensions: ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'webm', 'm4v'],
    destination: 'Video',
    enabled: true,
    action: 'move',
    color: '#fb7185',
    icon: 'video',
    description: 'Clips, movies and screen recordings'
  },
  {
    id: 'code',
    name: 'Code',
    extensions: [
      'py', 'js', 'ts', 'tsx', 'jsx', 'html', 'css', 'scss', 'json', 'xml', 'yml', 'yaml',
      'sql', 'sh', 'ps1', 'bat', 'c', 'cpp', 'h', 'java', 'cs', 'go', 'rs', 'rb', 'php',
      'ipynb', 'lua', 'sol'
    ],
    destination: 'Code',
    enabled: true,
    action: 'move',
    color: '#818cf8',
    icon: 'code',
    description: 'Source, scripts and data markup'
  },
  {
    id: 'data',
    name: 'Data',
    extensions: ['db', 'sqlite', 'sqlite3', 'parquet'],
    destination: 'Data',
    enabled: true,
    action: 'move',
    color: '#2dd4bf',
    icon: 'database',
    description: 'Databases and analytics datasets'
  },
  {
    id: 'ebooks',
    name: 'Ebooks',
    extensions: ['epub', 'mobi', 'azw3'],
    destination: 'Ebooks',
    enabled: true,
    action: 'move',
    color: '#f59e0b',
    icon: 'book',
    description: 'Epub, Kindle and digital books'
  },
  {
    id: 'fonts',
    name: 'Fonts',
    extensions: ['ttf', 'otf', 'woff', 'woff2'],
    destination: 'Fonts',
    enabled: true,
    action: 'move',
    color: '#c084fc',
    icon: 'type',
    description: 'Typefaces and web fonts'
  },
  {
    id: 'shortcuts',
    name: 'Shortcuts',
    extensions: ['lnk', 'url'],
    destination: 'Shortcuts',
    enabled: false,
    action: 'move',
    color: '#94a3b8',
    icon: 'link',
    description: 'Desktop shortcuts (off by default)'
  },
  {
    id: 'partials',
    name: 'Temp / Partials',
    extensions: ['crdownload', 'download', 'tmp', 'part'],
    destination: '_Quarantine',
    enabled: false,
    action: 'quarantine',
    color: '#f97316',
    icon: 'hourglass',
    description: 'Incomplete downloads — quarantined, never deleted'
  },
  {
    id: 'build',
    name: 'Build Artifacts',
    extensions: [
      'aux', 'log', 'out', 'toc', 'fls', 'fdb_latexmk', 'synctex', 'bbl', 'blg', 'cut', 'pyc'
    ],
    destination: 'Build Artifacts',
    enabled: false,
    action: 'move',
    color: '#64748b',
    icon: 'hammer',
    description: 'LaTeX and compiler output (off by default)'
  },
  {
    id: 'other',
    name: 'Other',
    extensions: [],
    destination: 'Other',
    enabled: false,
    action: 'move',
    color: '#7c8399',
    icon: 'layers',
    description: 'Everything unmatched (off by default)'
  }
]

export const IGNORED_FILE_NAMES = new Set([
  'desktop.ini',
  'thumbs.db',
  '.ds_store',
  '.localized',
  'icon\r'
])

export const PARTIAL_EXTENSIONS = new Set([
  'crdownload',
  'download',
  'partial',
  'part',
  'tmp',
  'temp',
  '!ut'
])
