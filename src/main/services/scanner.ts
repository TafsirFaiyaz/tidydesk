import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { FolderStats, ScannedFile, TypeCount } from '../../shared/types'
import { extensionOf } from './pathUtils'

const NEVER_DESCEND = new Set([
  'node_modules',
  '.git',
  '$recycle.bin',
  'system volume information',
  '.venv',
  'venv',
  '__pycache__'
])

interface HiddenCacheEntry {
  at: number
  paths: Set<string>
}

const hiddenCache = new Map<string, HiddenCacheEntry>()
const HIDDEN_CACHE_TTL = 20_000

/** Fast dotfile heuristic used even when attribute lookup is unavailable. */
function looksHidden(name: string): boolean {
  return (
    name.startsWith('.') ||
    name.toLowerCase() === 'desktop.ini' ||
    name.toLowerCase() === 'thumbs.db'
  )
}

function powershellHiddenScan(folderPath: string, recursive: boolean): Promise<Set<string>> {
  if (process.platform !== 'win32') return Promise.resolve(new Set())
  const cacheKey = `${folderPath.toLowerCase()}|${recursive}`
  const cached = hiddenCache.get(cacheKey)
  if (cached && Date.now() - cached.at < HIDDEN_CACHE_TTL) return Promise.resolve(cached.paths)

  const script = [
    "$ErrorActionPreference='SilentlyContinue'",
    '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8',
    '$p=$env:TIDY_SCAN_PATH',
    `Get-ChildItem -LiteralPath $p -Force -File${recursive ? ' -Recurse' : ''} -ErrorAction SilentlyContinue |`,
    "Where-Object { $_.Attributes -band ([System.IO.FileAttributes]::Hidden -bor [System.IO.FileAttributes]::System) } |",
    'ForEach-Object { $_.FullName }'
  ].join(' ')

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      {
        timeout: 20_000,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
        env: { ...process.env, TIDY_SCAN_PATH: folderPath }
      },
      (error, stdout) => {
        if (error) {
          resolve(new Set())
          return
        }
        const paths = new Set(
          stdout
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => path.resolve(line).toLowerCase())
        )
        hiddenCache.set(cacheKey, { at: Date.now(), paths })
        resolve(paths)
      }
    )
  })
}

export interface ScanOptions {
  includeSubfolders: boolean
  ignoreHidden: boolean
  /** Skip these absolute paths (used to ignore the sorted output folder). */
  excludeRoots?: string[]
  detectAttributes?: boolean
}

export interface ScanResult {
  stats: FolderStats
  files: ScannedFile[]
}

export async function scanFolder(folderPath: string, options: ScanOptions): Promise<ScanResult> {
  const resolvedFolder = path.resolve(folderPath)
  const excludeRoots = (options.excludeRoots ?? []).map((p) => path.resolve(p).toLowerCase())

  try {
    const stat = await fs.stat(resolvedFolder)
    if (!stat.isDirectory()) return { stats: emptyStats(resolvedFolder, false), files: [] }
  } catch {
    return { stats: emptyStats(resolvedFolder, false), files: [] }
  }

  const hiddenPaths =
    options.detectAttributes === false
      ? new Set<string>()
      : await powershellHiddenScan(resolvedFolder, options.includeSubfolders)

  const files: ScannedFile[] = []
  const typeMap = new Map<string, TypeCount>()
  let folderCount = 0
  let clutterFiles = 0
  let clutterSize = 0

  const isExcluded = (candidate: string): boolean => {
    const lower = candidate.toLowerCase()
    return excludeRoots.some((root) => lower === root || lower.startsWith(`${root}${path.sep}`))
  }

  async function walk(dir: string, depth: number): Promise<void> {
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (depth === 0) folderCount += 1
        if (!options.includeSubfolders) continue
        if (NEVER_DESCEND.has(entry.name.toLowerCase())) continue
        if (isExcluded(fullPath)) continue
        await walk(fullPath, depth + 1)
        continue
      }
      if (!entry.isFile()) continue
      if (isExcluded(fullPath)) continue

      let stat: import('node:fs').Stats
      try {
        stat = await fs.stat(fullPath)
      } catch {
        continue
      }

      const hiddenByAttribute = hiddenPaths.has(fullPath.toLowerCase())
      const hidden = hiddenByAttribute || looksHidden(entry.name)
      const ext = extensionOf(entry.name)
      const file: ScannedFile = {
        path: fullPath,
        name: entry.name,
        ext,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        hidden,
        system: hiddenByAttribute && !looksHidden(entry.name)
      }

      if (depth === 0) {
        clutterFiles += 1
        clutterSize += stat.size
      }

      // Hidden files still count in folder stats, but the planner skips them.
      files.push(file)
      const bucket = typeMap.get(ext || '—') ?? { ext: ext || '—', count: 0, size: 0 }
      bucket.count += 1
      bucket.size += stat.size
      typeMap.set(ext || '—', bucket)
    }
  }

  await walk(resolvedFolder, 0)

  const topTypes = [...typeMap.values()]
    .sort((a, b) => b.count - a.count || b.size - a.size)
    .slice(0, 8)

  const stats: FolderStats = {
    path: resolvedFolder,
    exists: true,
    fileCount: files.length,
    folderCount,
    totalSize: files.reduce((sum, file) => sum + file.size, 0),
    topTypes,
    clutterFiles,
    clutterSize,
    scannedAt: Date.now()
  }

  return { stats, files }
}

export async function scanSpecificFiles(paths: string[]): Promise<ScannedFile[]> {
  const out: ScannedFile[] = []
  for (const filePath of paths) {
    try {
      const stat = await fs.stat(filePath)
      if (!stat.isFile()) continue
      const name = path.basename(filePath)
      out.push({
        path: filePath,
        name,
        ext: extensionOf(name),
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        hidden: looksHidden(name),
        system: false
      })
    } catch {
      // Gone already — nothing to plan.
    }
  }
  return out
}

export function invalidateScanCaches(): void {
  hiddenCache.clear()
}

function emptyStats(folderPath: string, exists: boolean): FolderStats {
  return {
    path: folderPath,
    exists,
    fileCount: 0,
    folderCount: 0,
    totalSize: 0,
    topTypes: [],
    clutterFiles: 0,
    clutterSize: 0,
    scannedAt: Date.now()
  }
}
