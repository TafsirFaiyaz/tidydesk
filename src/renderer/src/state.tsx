import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type { JSX, ReactNode } from 'react'
import type {
  AppInfo,
  ApplyProgress,
  FolderConfig,
  FolderStats,
  JournalData,
  Settings,
  StatsPayload,
  UndoResult,
  WatcherStatus,
  WatchMode
} from '@shared/types'
import type { DataChanged, TidyDeskApi } from '@shared/api'
import { Modal } from './components/ui'
import { formatBytes } from './utils'

const api: TidyDeskApi = window.tidydesk

export type Page = 'overview' | 'preview' | 'timeline' | 'rules' | 'stats' | 'settings'

export interface ToastAction {
  label: string
  onClick: () => void | Promise<void>
}

export interface ToastOptions {
  title: string
  message?: string
  tone?: 'success' | 'info' | 'warning' | 'error'
  action?: ToastAction
  duration?: number
}

export interface Toast extends ToastOptions {
  id: string
}

export interface ConfirmOptions {
  title: string
  message: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void
}

interface AppContextValue {
  settings: Settings | null
  journal: JournalData
  stats: StatsPayload | null
  folderStats: Record<string, FolderStats>
  watcherStatus: WatcherStatus[]
  appInfo: AppInfo | null
  loading: boolean
  page: Page
  previewFolderId: string | null
  progress: (ApplyProgress & { folderId: string }) | null
  toasts: Toast[]
  folders: FolderConfig[]
  go: (page: Page, folderId?: string) => void
  setPreviewFolderId: (id: string | null) => void
  refresh: () => Promise<void>
  saveSettings: (next: Settings) => Promise<Settings>
  resetSettings: () => Promise<void>
  setWatch: (folderId: string, watch: boolean, mode?: WatchMode) => Promise<void>
  undoSession: (sessionId: string, options?: { skipConfirm?: boolean }) => Promise<void>
  undoEntries: (entryIds: string[]) => Promise<void>
  toast: (options: ToastOptions) => void
  dismissToast: (id: string) => void
  confirm: (options: ConfirmOptions) => Promise<boolean>
  clearProgress: () => void
  openPath: (target: string) => void
  revealPath: (target: string) => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}

const EMPTY_JOURNAL: JournalData = { version: 1, sessions: [], entries: [] }

export function AppProvider({ children }: { children: ReactNode }): JSX.Element {
  const [settings, setSettingsState] = useState<Settings | null>(null)
  const [journal, setJournal] = useState<JournalData>(EMPTY_JOURNAL)
  const [stats, setStats] = useState<StatsPayload | null>(null)
  const [folderStats, setFolderStats] = useState<Record<string, FolderStats>>({})
  const [watcherStatus, setWatcherStatus] = useState<WatcherStatus[]>([])
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState<Page>(() => {
    const stored = localStorage.getItem('tidydesk:page')
    return (['overview', 'preview', 'timeline', 'rules', 'stats', 'settings'] as Page[]).includes(stored as Page)
      ? (stored as Page)
      : 'overview'
  })
  const [previewFolderId, setPreviewFolderId] = useState<string | null>(null)
  const [progress, setProgress] = useState<(ApplyProgress & { folderId: string }) | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null)

  const settingsRef = useRef<Settings | null>(null)
  const journalRef = useRef<JournalData>(EMPTY_JOURNAL)
  const refreshTimer = useRef<number | null>(null)

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const toast = useCallback(
    (options: ToastOptions) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((current) => [...current.slice(-3), { ...options, id }])
      if (options.duration !== 0) {
        window.setTimeout(() => dismissToast(id), options.duration ?? 6500)
      }
    },
    [dismissToast]
  )

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ ...options, resolve })
    })
  }, [])

  const closeConfirm = useCallback(
    (value: boolean) => {
      setPendingConfirm((current) => {
        current?.resolve(value)
        return null
      })
    },
    []
  )

  const go = useCallback((nextPage: Page, folderId?: string) => {
    setPage(nextPage)
    localStorage.setItem('tidydesk:page', nextPage)
    if (folderId) setPreviewFolderId(folderId)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const loadFolderStats = useCallback(async (target: Settings) => {
    const results = await Promise.all(
      target.folders.map(async (folder) => {
        try {
          const value = await api.getFolderStats(folder.path, folder.includeSubfolders)
          return [folder.id, value] as const
        } catch {
          return [folder.id, null] as const
        }
      })
    )
    const map: Record<string, FolderStats> = {}
    for (const [id, value] of results) {
      if (value) map[id] = value
    }
    setFolderStats(map)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const nextSettings = await api.getSettings()
      settingsRef.current = nextSettings
      setSettingsState(nextSettings)
      const [nextJournal, nextStats, nextWatchers] = await Promise.all([
        api.getJournal(),
        api.getStats(),
        api.getWatcherStatus()
      ])
      journalRef.current = nextJournal
      setJournal(nextJournal)
      setStats(nextStats)
      setWatcherStatus(nextWatchers)
      await loadFolderStats(nextSettings)
    } catch (error) {
      toast({
        title: 'Could not refresh TidyDesk',
        message: error instanceof Error ? error.message : String(error),
        tone: 'error'
      })
    }
  }, [loadFolderStats, toast])

  const bootstrap = useCallback(async () => {
    try {
      const [nextSettings, info] = await Promise.all([api.getSettings(), api.appInfo()])
      settingsRef.current = nextSettings
      setSettingsState(nextSettings)
      setAppInfo(info)
      const [nextJournal, nextStats, nextWatchers] = await Promise.all([
        api.getJournal(),
        api.getStats(),
        api.getWatcherStatus()
      ])
      journalRef.current = nextJournal
      setJournal(nextJournal)
      setStats(nextStats)
      setWatcherStatus(nextWatchers)
      await loadFolderStats(nextSettings)
    } catch (error) {
      toast({
        title: 'TidyDesk could not start',
        message: error instanceof Error ? error.message : String(error),
        tone: 'error'
      })
    } finally {
      setLoading(false)
    }
  }, [loadFolderStats, toast])

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  // React to main-process changes with a small debounce to batch bursts.
  useEffect(() => {
    const off = api.onDataChanged((event: DataChanged) => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current)
      refreshTimer.current = window.setTimeout(() => {
        void refresh()
      }, event.reason === 'watch' ? 500 : 250)
    })
    return () => {
      off()
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current)
    }
  }, [refresh])

  useEffect(() => {
    const offProgress = api.onApplyProgress((next) => setProgress(next))
    const offPreview = api.onOpenPreview((folderId) => go('preview', folderId))
    const offWatcher = api.onWatcherEvent((event) => {
      if (event.mode === 'notify') {
        toast({
          title: `${event.count} new file${event.count === 1 ? '' : 's'} in ${event.folderLabel}`,
          message: `${event.sampleNames.slice(0, 3).join(', ')}${event.count > 3 ? '…' : ''} ready to organize`,
          tone: 'info',
          action: { label: 'Review', onClick: () => go('preview', event.folderId) }
        })
      } else {
        toast({
          title: `Auto-organizing ${event.count} new file${event.count === 1 ? '' : 's'}`,
          message: `Watch mode is sorting ${event.folderLabel}. Every move can be undone.`,
          tone: 'info'
        })
      }
      void refresh()
    })
    return () => {
      offProgress()
      offPreview()
      offWatcher()
    }
  }, [go, refresh, toast])

  // Theme handling (dark / light / system).
  useEffect(() => {
    const theme = settings?.theme ?? 'system'
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = (): void => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    if (theme === 'system') {
      media.addEventListener('change', apply)
      return () => media.removeEventListener('change', apply)
    }
    return undefined
  }, [settings?.theme])

  const saveSettings = useCallback(async (next: Settings) => {
    const saved = await api.saveSettings(next)
    settingsRef.current = saved
    setSettingsState(saved)
    return saved
  }, [])

  const resetSettings = useCallback(async () => {
    const confirmed = await confirm({
      title: 'Reset all TidyDesk settings?',
      message:
        'Rules, folders, thresholds and appearance go back to the defaults. Your journal and timeline are kept. No files are moved.',
      confirmLabel: 'Reset settings',
      tone: 'danger'
    })
    if (!confirmed) return
    const saved = await api.resetSettings()
    settingsRef.current = saved
    setSettingsState(saved)
    toast({ title: 'Settings restored to defaults', tone: 'success' })
    await refresh()
  }, [confirm, refresh, toast])

  const setWatch = useCallback(
    async (folderId: string, watch: boolean, mode?: WatchMode) => {
      const folder = settingsRef.current?.folders.find((item) => item.id === folderId)
      if (!folder) return
      const resolvedMode = mode ?? folder.watchMode
      if (watch && resolvedMode === 'auto' && !(folder.watch && folder.watchMode === 'auto')) {
        const confirmed = await confirm({
          title: `Turn on auto-organize for ${folder.label}?`,
          message:
            'New files that have finished downloading will be moved automatically into your sorted folders. Files are never overwritten or deleted, and every move can be undone from the timeline.',
          confirmLabel: 'Enable auto-organize'
        })
        if (!confirmed) return
      }
      try {
        const saved = await api.setWatch(folderId, watch, resolvedMode)
        settingsRef.current = saved
        setSettingsState(saved)
        toast({
          title: watch
            ? `${folder.label} watch is on${resolvedMode === 'auto' ? ' (auto-organize)' : ''}`
            : `${folder.label} watch is paused`,
          tone: watch ? 'success' : 'info'
        })
        const nextWatchers = await api.getWatcherStatus()
        setWatcherStatus(nextWatchers)
      } catch (error) {
        toast({
          title: 'Could not update watch mode',
          message: error instanceof Error ? error.message : String(error),
          tone: 'error'
        })
      }
    },
    [confirm, toast]
  )

  const reportUndo = useCallback(
    (result: UndoResult) => {
      const issues = result.failed + result.missing
      if (result.restored === 0 && issues > 0) {
        toast({
          title: 'Nothing could be restored',
          message: result.errors[0]?.message ?? 'The files are no longer at their sorted locations.',
          tone: 'warning'
        })
        return
      }
      toast({
        title: `Restored ${result.restored} file${result.restored === 1 ? '' : 's'}`,
        message: [
          result.renamed > 0 ? `${result.renamed} restored with a new name` : '',
          issues > 0 ? `${issues} could not be restored` : 'Back exactly where they came from'
        ]
          .filter(Boolean)
          .join(' · '),
        tone: issues > 0 ? 'warning' : 'success'
      })
    },
    [toast]
  )

  const undoSession = useCallback(
    async (sessionId: string, options?: { skipConfirm?: boolean }) => {
      const session = journalRef.current.sessions.find((item) => item.id === sessionId)
      const entries = journalRef.current.entries.filter(
        (entry) => entry.sessionId === sessionId && entry.status === 'moved'
      )
      if (entries.length === 0) {
        toast({ title: 'Nothing left to undo in this session', tone: 'info' })
        return
      }
      if (!options?.skipConfirm && entries.length > 2) {
        const confirmed = await confirm({
          title: `Undo ${entries.length} moves?`,
          message: `${session?.folderLabel ?? 'This folder'} files go back to their original locations. Nothing is deleted, and restored names never overwrite existing files.`,
          confirmLabel: 'Undo moves'
        })
        if (!confirmed) return
      }
      try {
        const result = await api.undoSession(sessionId)
        reportUndo(result)
        await refresh()
      } catch (error) {
        toast({
          title: 'Undo failed',
          message: error instanceof Error ? error.message : String(error),
          tone: 'error'
        })
      }
    },
    [confirm, refresh, reportUndo, toast]
  )

  const undoEntries = useCallback(
    async (entryIds: string[]) => {
      if (entryIds.length === 0) return
      try {
        const result = await api.undoEntries(entryIds)
        reportUndo(result)
        await refresh()
      } catch (error) {
        toast({
          title: 'Undo failed',
          message: error instanceof Error ? error.message : String(error),
          tone: 'error'
        })
      }
    },
    [refresh, reportUndo, toast]
  )

  const openPath = useCallback((target: string) => {
    void api.openPath(target)
  }, [])

  const revealPath = useCallback((target: string) => {
    void api.revealPath(target)
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      journal,
      stats,
      folderStats,
      watcherStatus,
      appInfo,
      loading,
      page,
      previewFolderId,
      progress,
      toasts,
      folders: settings?.folders ?? [],
      go,
      setPreviewFolderId,
      refresh,
      saveSettings,
      resetSettings,
      setWatch,
      undoSession,
      undoEntries,
      toast,
      dismissToast,
      confirm,
      clearProgress: () => setProgress(null),
      openPath,
      revealPath
    }),
    [
      settings,
      journal,
      stats,
      folderStats,
      watcherStatus,
      appInfo,
      loading,
      page,
      previewFolderId,
      progress,
      toasts,
      go,
      refresh,
      saveSettings,
      resetSettings,
      setWatch,
      undoSession,
      undoEntries,
      toast,
      dismissToast,
      confirm,
      openPath,
      revealPath
    ]
  )

  return (
    <AppContext.Provider value={value}>
      {children}
      <Modal
        open={Boolean(pendingConfirm)}
        onClose={() => closeConfirm(false)}
        title={pendingConfirm?.title ?? ''}
        width={480}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => closeConfirm(false)}>
              {pendingConfirm?.cancelLabel ?? 'Cancel'}
            </button>
            <button
              className={`btn ${pendingConfirm?.tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
              onClick={() => closeConfirm(true)}
            >
              {pendingConfirm?.confirmLabel ?? 'Confirm'}
            </button>
          </>
        }
      >
        <div className="confirm-body">{pendingConfirm?.message}</div>
      </Modal>
      <ToastViewport />
    </AppContext.Provider>
  )
}

function ToastViewport(): JSX.Element {
  const { toasts, dismissToast } = useApp()
  return (
    <div className="toast-viewport" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.tone ?? 'info'}`}>
          <div className="toast-content">
            <strong>{toast.title}</strong>
            {toast.message ? <span>{toast.message}</span> : null}
          </div>
          {toast.action ? (
            <button
              className="toast-action"
              onClick={() => {
                dismissToast(toast.id)
                void toast.action?.onClick()
              }}
            >
              {toast.action.label}
            </button>
          ) : null}
          <button className="toast-close" aria-label="Dismiss" onClick={() => dismissToast(toast.id)}>
            ×
          </button>
          <span className="toast-progress" style={{ animationDuration: `${toast.duration ?? 6500}ms` }} />
        </div>
      ))}
    </div>
  )
}

export function UndoSummary({ result }: { result: UndoResult }): JSX.Element {
  return (
    <span>
      {result.restored} restored
      {result.renamed > 0 ? ` · ${result.renamed} renamed` : ''}
      {result.missing > 0 ? ` · ${result.missing} missing` : ''}
      {result.failed > 0 ? ` · ${result.failed} failed` : ''}
    </span>
  )
}

export function formatMoveCount(count: number): string {
  return `${count} file${count === 1 ? '' : 's'}`
}

export function formatSessionSize(size: number): string {
  return formatBytes(size)
}
