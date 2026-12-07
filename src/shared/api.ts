import type {
  AppInfo,
  ApplyProgress,
  ApplyRequest,
  ApplyResult,
  DetectResult,
  FolderStats,
  JournalData,
  Plan,
  Settings,
  StatsPayload,
  UndoResult,
  WatcherEvent,
  WatcherStatus,
  WatchMode
} from './types'

export interface DataChanged {
  reason: 'apply' | 'undo' | 'settings' | 'reset' | 'watch'
  at: number
  error?: string
}

export interface TidyDeskApi {
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<Settings>
  resetSettings(): Promise<Settings>
  detectFolders(): Promise<DetectResult>
  pickFolder(): Promise<string | null>
  getFolderStats(folderPath: string, includeSubfolders: boolean): Promise<FolderStats>
  preview(folderId: string): Promise<Plan>
  apply(request: ApplyRequest): Promise<ApplyResult>
  getJournal(): Promise<JournalData>
  undoEntries(entryIds: string[]): Promise<UndoResult>
  undoSession(sessionId: string): Promise<UndoResult>
  getStats(): Promise<StatsPayload>
  getWatcherStatus(): Promise<WatcherStatus[]>
  setWatch(folderId: string, watch: boolean, mode?: WatchMode): Promise<Settings>
  appInfo(): Promise<AppInfo>
  openPath(target: string): Promise<void>
  revealPath(target: string): Promise<void>
  openDataFolder(): Promise<void>
  onApplyProgress(cb: (progress: ApplyProgress & { folderId: string }) => void): () => void
  onWatcherEvent(cb: (event: WatcherEvent) => void): () => void
  onDataChanged(cb: (event: DataChanged) => void): () => void
  onOpenPreview(cb: (folderId: string) => void): () => void
}

export const IPC = {
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  settingsReset: 'settings:reset',
  foldersDetect: 'folders:detect',
  foldersPick: 'folders:pick',
  foldersStats: 'folders:stats',
  planPreview: 'plan:preview',
  planApply: 'plan:apply',
  journalGet: 'journal:get',
  journalUndoEntries: 'journal:undoEntries',
  journalUndoSession: 'journal:undoSession',
  statsGet: 'stats:get',
  watcherStatus: 'watcher:status',
  watcherSet: 'watcher:set',
  appInfo: 'app:info',
  appOpenPath: 'app:openPath',
  appRevealPath: 'app:revealPath',
  appOpenData: 'app:openData',
  evtApplyProgress: 'evt:apply-progress',
  evtWatcherEvent: 'evt:watcher-event',
  evtDataChanged: 'evt:data-changed',
  evtOpenPreview: 'evt:open-preview'
} as const
