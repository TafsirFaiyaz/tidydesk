import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Notification,
  shell
} from 'electron'
import type {
  AppInfo,
  ApplyRequest,
  ApplyResult,
  FolderConfig,
  FolderStats,
  JournalData,
  Plan,
  Settings,
  StatsPayload,
  UndoResult,
  WatcherEvent,
  WatcherStatus,
  WatchMode
} from '../shared/types'
import { IPC } from '../shared/api'
import { createDefaultSettings } from '../shared/settings'
import { isPartialFile } from './services/rules'
import { buildPlan } from './services/planner'
import { detectFolders } from './services/folders'
import { executePlan } from './services/executor'
import { JournalStore } from './services/journal'
import { scanFolder, invalidateScanCaches } from './services/scanner'
import { computeJournalStats } from './services/stats'
import { SettingsStore } from './services/settingsStore'
import { undoEntries } from './services/undo'
import { WatchManager } from './services/watcher'

export interface Controller {
  settings: Settings
  dataDir: string
  journalPath: string
  shutdown: () => Promise<void>
}

let currentWindow: BrowserWindow | null = null
let currentSettings: Settings | null = null
let journal: JournalStore | null = null
let watcher: WatchManager | null = null
let dataDir = ''
let busy = new Set<string>()
let lastNotifyAt = new Map<string, number>()

function getWindow(): BrowserWindow | null {
  return currentWindow && !currentWindow.isDestroyed() ? currentWindow : null
}

function send(channel: string, payload: unknown): void {
  const win = getWindow()
  if (win) win.webContents.send(channel, payload)
}

function broadcastChanged(
  reason: 'apply' | 'undo' | 'settings' | 'reset' | 'watch',
  error?: string
): void {
  send(IPC.evtDataChanged, { reason, at: Date.now(), ...(error ? { error } : {}) })
}

function getFolder(folderId: string): FolderConfig {
  const folder = currentSettings?.folders.find((item) => item.id === folderId)
  if (!folder) throw new Error('Folder is not configured')
  return folder
}

function destinationRootFor(folder: FolderConfig): string {
  return path.resolve(folder.path, folder.destinationRoot)
}

async function previewFolder(folderId: string): Promise<Plan> {
  if (!currentSettings) throw new Error('Settings not loaded')
  const folder = getFolder(folderId)
  if (!folder.enabled) throw new Error(`${folder.label} is disabled`)
  const destinationRoot = destinationRootFor(folder)
  const scan = await scanFolder(folder.path, {
    includeSubfolders: folder.includeSubfolders,
    ignoreHidden: currentSettings.ignoreHidden,
    excludeRoots: [destinationRoot]
  })
  const built = await buildPlan(scan.files, {
    folderId: folder.id,
    folderPath: folder.path,
    folderLabel: folder.label,
    destinationRoot: folder.destinationRoot,
    rules: currentSettings.rules,
    ignoreHidden: currentSettings.ignoreHidden,
    stalePartialDays: currentSettings.stalePartialDays,
    exists: async (candidate) => {
      try {
        await fs.promises.access(candidate)
        return true
      } catch {
        return false
      }
    }
  })

  return {
    id: randomUUID(),
    folderId: folder.id,
    folderPath: folder.path,
    folderLabel: folder.label,
    destinationRoot,
    createdAt: Date.now(),
    rows: built.rows,
    summary: built.summary,
    stats: scan.stats
  }
}

async function applyFolder(
  request: ApplyRequest,
  source: 'manual' | 'watch' = 'manual'
): Promise<ApplyResult> {
  if (!currentSettings || !journal) throw new Error('TidyDesk is still starting')
  if (busy.has(request.folderId)) {
    throw new Error('An organize run is already in progress for this folder')
  }
  busy.add(request.folderId)
  try {
    const plan = await previewFolder(request.folderId)
    const result = await executePlan(plan, {
      journal,
      selectedPaths: request.sourcePaths,
      source,
      managedFolderPath: plan.folderPath,
      onProgress: (progress) => {
        send(IPC.evtApplyProgress, { ...progress, folderId: request.folderId })
      }
    })
    invalidateScanCaches()
    broadcastChanged('apply')
    return result
  } finally {
    busy.delete(request.folderId)
  }
}

async function runUndo(entryIds: string[]): Promise<UndoResult> {
  if (!currentSettings || !journal) throw new Error('TidyDesk is still starting')
  const result = await undoEntries(entryIds, {
    journal,
    clearEmptyFolders: currentSettings.clearEmptyFolders
  })
  invalidateScanCaches()
  broadcastChanged('undo')
  return result
}

async function collectStalePartials(): Promise<{ count: number; size: number }> {
  if (!currentSettings) return { count: 0, size: 0 }
  let count = 0
  let size = 0
  const cutoff = Date.now() - currentSettings.stalePartialDays * 86_400_000
  for (const folder of currentSettings.folders) {
    if (!folder.enabled) continue
    const scan = await scanFolder(folder.path, {
      includeSubfolders: false,
      ignoreHidden: true,
      excludeRoots: [destinationRootFor(folder)],
      detectAttributes: false
    })
    for (const file of scan.files) {
      if (isPartialFile(file.name) && file.mtimeMs <= cutoff) {
        count += 1
        size += file.size
      }
    }
  }
  return { count, size }
}

async function getStats(): Promise<StatsPayload> {
  if (!currentSettings || !journal) throw new Error('TidyDesk is still starting')
  const data = await journal.getData()
  const stats = computeJournalStats(data, currentSettings.rules)
  const stalePartials = await collectStalePartials()
  return { ...stats, stalePartials }
}

function notify(title: string, body: string, folderId?: string): void {
  if (!Notification.isSupported()) return
  if (folderId) {
    const last = lastNotifyAt.get(folderId) ?? 0
    if (Date.now() - last < 45_000) return
    lastNotifyAt.set(folderId, Date.now())
  }
  const notification = new Notification({ title, body, silent: false })
  notification.on('click', () => {
    const win = getWindow()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
    if (folderId) send(IPC.evtOpenPreview, folderId)
  })
  notification.show()
}

async function restartWatchers(): Promise<void> {
  if (!watcher) return
  await watcher.stopAll()
  await watcher.sync()
}

export async function createController(): Promise<Controller> {
  dataDir = process.env.TIDY_DESK_DATA || app.getPath('userData')
  await fs.promises.mkdir(dataDir, { recursive: true })

  const settingsStore = new SettingsStore(dataDir, () => createDefaultSettings(detectFolders()))
  journal = new JournalStore(dataDir)
  await journal.init()
  currentSettings = await settingsStore.load()

  watcher = new WatchManager(() => currentSettings as Settings)

  watcher.on('batch', (payload: { event: WatcherEvent; files: string[]; mode: WatchMode }) => {
    send(IPC.evtWatcherEvent, payload.event)
    if (payload.mode === 'notify') {
      const win = getWindow()
      if (!win || !win.isFocused()) {
        notify(
          'TidyDesk found new files',
          `${payload.event.count} new file${payload.event.count === 1 ? '' : 's'} in ${payload.event.folderLabel} ready to organize`,
          payload.event.folderId
        )
      }
      return
    }
    void (async () => {
      try {
        const result = await applyFolder(
          { folderId: payload.event.folderId, sourcePaths: payload.files },
          'watch'
        )
        if (result.moved > 0) {
          const win = getWindow()
          if (!win || !win.isFocused()) {
            notify(
              'TidyDesk auto-organized files',
              `${result.moved} new file${result.moved === 1 ? '' : 's'} sorted in ${payload.event.folderLabel}. Undo anytime.`,
              payload.event.folderId
            )
          }
        }
      } catch (error) {
        broadcastChanged('watch', error instanceof Error ? error.message : String(error))
      }
    })()
  })

  watcher.on('watch-error', (payload: { folderId: string; error: string }) => {
    console.warn('Watcher error', payload)
  })

  await watcher.sync()

  // Settings
  ipcMain.handle(IPC.settingsGet, () => currentSettings)
  ipcMain.handle(IPC.settingsSave, async (_event, input: Settings) => {
    const before = JSON.stringify(currentSettings?.folders.map((f) => [f.id, f.watch, f.path, f.includeSubfolders]))
    currentSettings = await settingsStore.save(input)
    const after = JSON.stringify(currentSettings.folders.map((f) => [f.id, f.watch, f.path, f.includeSubfolders]))
    if (before !== after) await restartWatchers()
    broadcastChanged('settings')
    return currentSettings
  })
  ipcMain.handle(IPC.settingsReset, async () => {
    currentSettings = await settingsStore.reset()
    await restartWatchers()
    broadcastChanged('reset')
    return currentSettings
  })

  // Folders
  ipcMain.handle(IPC.foldersDetect, () => detectFolders())
  ipcMain.handle(IPC.foldersPick, async () => {
    const win = getWindow()
    const result = win
      ? await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose a folder to manage' })
      : await dialog.showOpenDialog({ properties: ['openDirectory'], title: 'Choose a folder to manage' })
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
  })
  ipcMain.handle(IPC.foldersStats, async (_event, folderPath: string, includeSubfolders: boolean): Promise<FolderStats> => {
    const folder = currentSettings?.folders.find((item) => path.resolve(item.path) === path.resolve(folderPath))
    const scan = await scanFolder(folderPath, {
      includeSubfolders: Boolean(includeSubfolders),
      ignoreHidden: currentSettings?.ignoreHidden ?? true,
      excludeRoots: folder ? [destinationRootFor(folder)] : []
    })
    return scan.stats
  })

  // Plan + apply
  ipcMain.handle(IPC.planPreview, (_event, folderId: string) => previewFolder(folderId))
  ipcMain.handle(IPC.planApply, (_event, request: ApplyRequest) => applyFolder(request, 'manual'))

  // Journal + undo
  ipcMain.handle(IPC.journalGet, (): Promise<JournalData> => {
    if (!journal) throw new Error('Journal not ready')
    return journal.getData()
  })
  ipcMain.handle(IPC.journalUndoEntries, (_event, entryIds: string[]) => runUndo(entryIds))
  ipcMain.handle(IPC.journalUndoSession, async (_event, sessionId: string) => {
    if (!journal) throw new Error('Journal not ready')
    const data = await journal.getData()
    const ids = data.entries
      .filter((entry) => entry.sessionId === sessionId && entry.status === 'moved')
      .map((entry) => entry.id)
    return runUndo(ids)
  })

  // Stats
  ipcMain.handle(IPC.statsGet, () => getStats())

  // Watchers
  ipcMain.handle(IPC.watcherStatus, (): WatcherStatus[] => watcher?.status() ?? [])
  ipcMain.handle(IPC.watcherSet, async (_event, folderId: string, watch: boolean, mode?: WatchMode) => {
    if (!currentSettings) throw new Error('Settings not loaded')
    currentSettings = {
      ...currentSettings,
      folders: currentSettings.folders.map((folder) =>
        folder.id === folderId
          ? { ...folder, watch: Boolean(watch), watchMode: mode ?? folder.watchMode }
          : folder
      )
    }
    const saved = await settingsStore.save(currentSettings)
    currentSettings = saved
    await watcher?.sync()
    broadcastChanged('watch')
    return currentSettings
  })

  // App shell
  ipcMain.handle(IPC.appInfo, (): AppInfo => ({
    version: app.getVersion(),
    dataDir,
    journalPath: path.join(dataDir, 'journal.json'),
    platform: process.platform,
    home: app.getPath('home')
  }))
  ipcMain.handle(IPC.appOpenPath, async (_event, target: string) => {
    await shell.openPath(target)
  })
  ipcMain.handle(IPC.appRevealPath, (_event, target: string) => {
    shell.showItemInFolder(target)
  })
  ipcMain.handle(IPC.appOpenData, async () => {
    await shell.openPath(dataDir)
  })

  return {
    settings: currentSettings,
    dataDir,
    journalPath: path.join(dataDir, 'journal.json'),
    shutdown: async () => {
      await watcher?.stopAll()
    }
  }
}

export function attachWindow(win: BrowserWindow): void {
  currentWindow = win
}
