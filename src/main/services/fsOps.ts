import fs from 'node:fs/promises'
import path from 'node:path'
import { friendlyError } from './pathUtils'

export async function pathExists(candidate: string): Promise<boolean> {
  try {
    await fs.access(candidate)
    return true
  } catch {
    return false
  }
}

/**
 * Moves a file without ever overwriting. Uses rename (atomic on the same
 * volume) and falls back to copy + delete across volumes. Existing destination
 * files are never replaced: COPYFILE_EXCL guards the fallback.
 */
export async function moveFile(source: string, destination: string): Promise<void> {
  if (path.resolve(source).toLowerCase() === path.resolve(destination).toLowerCase()) {
    throw new Error('Source and destination are the same file')
  }
  await fs.mkdir(path.dirname(destination), { recursive: true })
  try {
    await fs.rename(source, destination)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EXDEV') throw error
    const stat = await fs.stat(source)
    await fs.copyFile(source, destination, fs.constants.COPYFILE_EXCL)
    try {
      await fs.utimes(destination, stat.atime, stat.mtime)
    } catch {
      // Timestamps are best-effort.
    }
    await fs.unlink(source)
  }
}

/** Removes empty directories upward, never removing `stopAt` itself. */
export async function pruneEmptyParents(startDir: string, stopAt: string): Promise<void> {
  const stop = path.resolve(stopAt)
  let current = path.resolve(startDir)
  for (let guard = 0; guard < 32; guard += 1) {
    if (current === stop) return
    if (!current.toLowerCase().startsWith(stop.toLowerCase() + path.sep)) return
    try {
      const entries = await fs.readdir(current)
      if (entries.length > 0) return
      await fs.rmdir(current)
      current = path.dirname(current)
    } catch {
      return
    }
  }
}

export { friendlyError }
