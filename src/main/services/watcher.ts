import fs from 'node:fs/promises'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import chokidar, { type FSWatcher } from 'chokidar'
import type { FolderConfig, Settings, WatcherEvent, WatcherStatus } from '../../shared/types'

const DEBOUNCE_MS = 1200

interface PendingBatch {
  paths: Set<string>
  timer: NodeJS.Timeout | null
  lastEventAt: number
}

/**
 * Per-folder watcher with stability filtering:
 *  - waits for chokidar's awaitWriteFinish window,
 *  - debounces bursts,
 *  - ignores the sorted output folder, dotfiles and too-fresh files,
 *  - never watches recursively unless the folder opts in.
 */
export class WatchManager extends EventEmitter {
  private watchers = new Map<string, FSWatcher>()
  private pending = new Map<string, PendingBatch>()
  private folders = new Map<string, FolderConfig>()
  private getSettings: () => Settings

  constructor(getSettings: () => Settings) {
    super()
    this.getSettings = getSettings
  }

  async sync(): Promise<void> {
    const settings = this.getSettings()
    for (const [id, watcher] of [...this.watchers]) {
      const folder = settings.folders.find((item) => item.id === id)
      if (!folder || !folder.enabled || !folder.watch) {
        await this.stop(id)
        this.watchers.delete(id)
      }
    }
    for (const folder of settings.folders) {
      if (!folder.enabled || !folder.watch) continue
      if (this.watchers.has(folder.id)) {
        this.folders.set(folder.id, folder)
        continue
      }
      await this.start(folder)
    }
  }

  async start(folder: FolderConfig): Promise<void> {
    await this.stop(folder.id)
    this.folders.set(folder.id, folder)
    const settings = this.getSettings()
    const destinationRoot = path.resolve(folder.path, folder.destinationRoot).toLowerCase()
    const folderPath = path.resolve(folder.path).toLowerCase()

    const watcher = chokidar.watch(folder.path, {
      depth: folder.includeSubfolders ? undefined : 0,
      ignoreInitial: true,
      persistent: true,
      followSymlinks: false,
      awaitWriteFinish: {
        stabilityThreshold: Math.max(500, settings.stabilityMs),
        pollInterval: 200
      },
      ignored: (candidate) => {
        const lower = path.resolve(candidate).toLowerCase()
        if (lower === destinationRoot || lower.startsWith(`${destinationRoot}${path.sep}`)) return true
        const base = path.basename(lower)
        if (base.startsWith('.')) return true
        if (base === 'node_modules' || base === '.git' || base === '$recycle.bin') return true
        if (lower === folderPath) return false
        return false
      }
    })

    watcher.on('add', (filePath) => {
      if (!filePath.toLowerCase().startsWith(folderPath + path.sep)) return
      this.queue(folder.id, filePath)
    })
    watcher.on('error', (error) => {
      this.emit('watch-error', { folderId: folder.id, error: String(error) })
    })

    this.watchers.set(folder.id, watcher)
  }

  async stop(folderId: string): Promise<void> {
    const watcher = this.watchers.get(folderId)
    if (watcher) {
      await watcher.close().catch(() => undefined)
      this.watchers.delete(folderId)
    }
    const pending = this.pending.get(folderId)
    if (pending?.timer) clearTimeout(pending.timer)
    this.pending.delete(folderId)
  }

  async stopAll(): Promise<void> {
    for (const id of [...this.watchers.keys()]) await this.stop(id)
  }

  private queue(folderId: string, filePath: string): void {
    const folder = this.folders.get(folderId)
    if (!folder) return
    let batch = this.pending.get(folderId)
    if (!batch) {
      batch = { paths: new Set(), timer: null, lastEventAt: Date.now() }
      this.pending.set(folderId, batch)
    }
    batch.paths.add(filePath)
    batch.lastEventAt = Date.now()
    if (batch.timer) clearTimeout(batch.timer)
    batch.timer = setTimeout(() => {
      void this.flush(folderId)
    }, DEBOUNCE_MS)
  }

  private async flush(folderId: string): Promise<void> {
    const folder = this.folders.get(folderId) ?? this.getSettings().folders.find((f) => f.id === folderId)
    const batch = this.pending.get(folderId)
    if (!folder || !batch) return
    this.pending.delete(folderId)
    if (batch.timer) clearTimeout(batch.timer)

    const files: string[] = []
    const now = Date.now()
    for (const filePath of batch.paths) {
      try {
        const stat = await fs.stat(filePath)
        if (!stat.isFile() || stat.size === 0) continue
        if (now - stat.mtimeMs < 750) continue
        if (path.basename(filePath).startsWith('.')) continue
        if (!folder.includeSubfolders && path.dirname(filePath).toLowerCase() !== path.resolve(folder.path).toLowerCase()) {
          continue
        }
        files.push(filePath)
      } catch {
        // File disappeared before it settled.
      }
    }
    if (files.length === 0) return

    const mode = this.getSettings().folders.find((f) => f.id === folderId)?.watchMode ?? 'notify'
    const event: WatcherEvent = {
      folderId,
      folderPath: folder.path,
      folderLabel: folder.label,
      count: files.length,
      sampleNames: files.slice(0, 5).map((file) => path.basename(file)),
      mode,
      at: Date.now()
    }
    this.emit('batch', { event, files, mode })
  }

  status(): WatcherStatus[] {
    const settings = this.getSettings()
    return settings.folders.map((folder) => {
      const pending = this.pending.get(folder.id)
      return {
        folderId: folder.id,
        running: this.watchers.has(folder.id),
        mode: folder.watchMode,
        pending: pending?.paths.size ?? 0,
        lastEventAt: pending?.lastEventAt ?? null
      }
    })
  }
}
