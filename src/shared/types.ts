export type RuleAction = 'move' | 'quarantine'
export type WatchMode = 'notify' | 'auto'
export type FolderKind = 'downloads' | 'desktop' | 'custom'
export type ThemeMode = 'dark' | 'light' | 'system'
export type PlanStatus = 'move' | 'skip' | 'conflict'
export type EntryStatus = 'moved' | 'undone' | 'failed'

export interface Rule {
  id: string
  name: string
  extensions: string[]
  /** Folder name (relative to the folder's destination root). */
  destination: string
  enabled: boolean
  action: RuleAction
  color: string
  icon: string
  description: string
}

export interface FolderConfig {
  id: string
  path: string
  label: string
  kind: FolderKind
  enabled: boolean
  includeSubfolders: boolean
  watch: boolean
  watchMode: WatchMode
  /** Relative folder where sorted categories are created, e.g. "_Sorted". */
  destinationRoot: string
}

export interface Settings {
  version: number
  theme: ThemeMode
  rules: Rule[]
  folders: FolderConfig[]
  /** Files moved in one apply that trigger a confirmation dialog. */
  confirmThreshold: number
  clearEmptyFolders: boolean
  ignoreHidden: boolean
  /** Only quarantine .download/.crdownload/etc. older than this many days. */
  stalePartialDays: number
  /** chokidar stability window in ms. */
  stabilityMs: number
  /** Show undo toast after an organize run. */
  showUndoToast: boolean
}

export interface ScannedFile {
  path: string
  name: string
  ext: string
  size: number
  mtimeMs: number
  hidden: boolean
  system: boolean
}

export interface TypeCount {
  ext: string
  count: number
  size: number
}

export interface FolderStats {
  path: string
  exists: boolean
  fileCount: number
  folderCount: number
  totalSize: number
  topTypes: TypeCount[]
  /** Number of loose top-level files (clutter). */
  clutterFiles: number
  clutterSize: number
  scannedAt: number
}

export interface PlanRow {
  id: string
  sourcePath: string
  name: string
  ext: string
  size: number
  mtimeMs: number
  ruleId: string | null
  ruleName: string
  category: string
  action: RuleAction
  destinationPath: string
  status: PlanStatus
  reason: string
  /** True when the destination was renamed to avoid a collision. */
  renamed: boolean
  color: string
  icon: string
}

export interface PlanSummary {
  total: number
  move: number
  skip: number
  conflict: number
  quarantine: number
  bytesToMove: number
  bytesSkipped: number
}

export interface Plan {
  id: string
  folderId: string
  folderPath: string
  folderLabel: string
  destinationRoot: string
  createdAt: number
  rows: PlanRow[]
  summary: PlanSummary
  stats: FolderStats
}

export interface ApplyRequest {
  folderId: string
  /** When omitted, every "move"/"conflict" row in the fresh plan is applied. */
  sourcePaths?: string[]
}

export interface ApplyProgress {
  done: number
  total: number
  currentName: string
  bytesDone: number
  phase: 'moving' | 'finishing'
}

export interface ApplyResult {
  sessionId: string | null
  moved: number
  failed: number
  skipped: number
  bytesMoved: number
  errors: { path: string; message: string }[]
  entries: JournalEntry[]
}

export interface JournalEntry {
  id: string
  sessionId: string
  timestamp: number
  sourcePath: string
  destinationPath: string
  size: number
  ruleId: string
  ruleName: string
  category: string
  action: RuleAction
  status: EntryStatus
  undoneAt?: number
  restoredTo?: string
  error?: string
}

export interface JournalSession {
  id: string
  folderPath: string
  folderLabel: string
  startedAt: number
  finishedAt: number
  movedCount: number
  failedCount: number
  undoneCount?: number
  totalSize: number
  source: 'manual' | 'watch'
}

export interface JournalData {
  version: 1
  sessions: JournalSession[]
  entries: JournalEntry[]
}

export interface UndoResult {
  restored: number
  renamed: number
  failed: number
  missing: number
  errors: { path: string; message: string }[]
  entries: JournalEntry[]
}

export interface WatcherEvent {
  folderId: string
  folderPath: string
  folderLabel: string
  count: number
  sampleNames: string[]
  mode: WatchMode
  at: number
}

export interface WatcherStatus {
  folderId: string
  running: boolean
  mode: WatchMode
  pending: number
  lastEventAt: number | null
}

export interface DayBucket {
  date: string
  count: number
  size: number
}

export interface CategoryBucket {
  category: string
  color: string
  count: number
  size: number
}

export interface StatsPayload {
  todayCount: number
  todaySize: number
  weekCount: number
  weekSize: number
  allTimeCount: number
  allTimeSize: number
  undoneCount: number
  biggestSession: JournalSession | null
  sessionCount: number
  topCategories: CategoryBucket[]
  days: DayBucket[]
  stalePartials: { count: number; size: number }
}

export interface DetectResult {
  downloads: string | null
  desktop: string | null
}

export interface AppInfo {
  version: string
  dataDir: string
  journalPath: string
  platform: string
  home: string
}
