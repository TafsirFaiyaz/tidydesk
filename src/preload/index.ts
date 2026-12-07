import { contextBridge, ipcRenderer } from 'electron'
import type { Settings, WatchMode } from '../shared/types'
import { IPC } from '../shared/api'
import type { TidyDeskApi } from '../shared/api'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: TidyDeskApi = {
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet),
  saveSettings: (settings: Settings) => ipcRenderer.invoke(IPC.settingsSave, settings),
  resetSettings: () => ipcRenderer.invoke(IPC.settingsReset),
  detectFolders: () => ipcRenderer.invoke(IPC.foldersDetect),
  pickFolder: () => ipcRenderer.invoke(IPC.foldersPick),
  getFolderStats: (folderPath: string, includeSubfolders: boolean) =>
    ipcRenderer.invoke(IPC.foldersStats, folderPath, includeSubfolders),
  preview: (folderId: string) => ipcRenderer.invoke(IPC.planPreview, folderId),
  apply: (request) => ipcRenderer.invoke(IPC.planApply, request),
  getJournal: () => ipcRenderer.invoke(IPC.journalGet),
  undoEntries: (entryIds: string[]) => ipcRenderer.invoke(IPC.journalUndoEntries, entryIds),
  undoSession: (sessionId: string) => ipcRenderer.invoke(IPC.journalUndoSession, sessionId),
  getStats: () => ipcRenderer.invoke(IPC.statsGet),
  getWatcherStatus: () => ipcRenderer.invoke(IPC.watcherStatus),
  setWatch: (folderId: string, watch: boolean, mode?: WatchMode) =>
    ipcRenderer.invoke(IPC.watcherSet, folderId, watch, mode),
  appInfo: () => ipcRenderer.invoke(IPC.appInfo),
  openPath: (target: string) => ipcRenderer.invoke(IPC.appOpenPath, target),
  revealPath: (target: string) => ipcRenderer.invoke(IPC.appRevealPath, target),
  openDataFolder: () => ipcRenderer.invoke(IPC.appOpenData),
  onApplyProgress: (cb) => subscribe(IPC.evtApplyProgress, cb),
  onWatcherEvent: (cb) => subscribe(IPC.evtWatcherEvent, cb),
  onDataChanged: (cb) => subscribe(IPC.evtDataChanged, cb),
  onOpenPreview: (cb) => subscribe(IPC.evtOpenPreview, cb)
}

contextBridge.exposeInMainWorld('tidydesk', api)
