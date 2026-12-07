import fs from 'node:fs/promises'
import path from 'node:path'
import type { JournalData, JournalEntry, UndoResult } from '../../shared/types'
import { moveFile, pathExists, pruneEmptyParents } from './fsOps'
import { JournalStore } from './journal'
import { findFreePath, friendlyError } from './pathUtils'

export interface UndoOptions {
  journal: JournalStore
  clearEmptyFolders: boolean
  onProgress?: (done: number, total: number, current: string) => void
}

/**
 * Restores moved files to their original paths. Never overwrites: if the
 * original name is taken again, the file is restored as "name (2).ext".
 */
export async function undoEntries(entryIds: string[], options: UndoOptions): Promise<UndoResult> {
  const data: JournalData = await options.journal.getData()
  const wanted = new Set(entryIds)
  const entries = data.entries
    .filter((entry) => wanted.has(entry.id) && entry.status === 'moved')
    .sort((a, b) => b.timestamp - a.timestamp)

  const sessionById = new Map(data.sessions.map((session) => [session.id, session]))
  const reserved = new Set<string>()
  const updated: JournalEntry[] = []
  const errors: { path: string; message: string }[] = []
  let restored = 0
  let renamed = 0
  let failed = 0
  let missing = 0
  let done = 0

  if (entries.length === 0) {
    return { restored: 0, renamed: 0, failed: 0, missing: 0, errors: [], entries: [] }
  }

  for (const entry of entries) {
    done += 1
    options.onProgress?.(done, entries.length, path.basename(entry.destinationPath))
    try {
      if (!(await pathExists(entry.destinationPath))) {
        missing += 1
        errors.push({
          path: entry.destinationPath,
          message: 'File is no longer at the sorted location — cannot restore it'
        })
        continue
      }

      const free = await findFreePath(entry.sourcePath, pathExists, reserved)
      await fs.mkdir(path.dirname(free.path), { recursive: true })
      await moveFile(entry.destinationPath, free.path)

      restored += 1
      if (free.renamed) renamed += 1

      updated.push({
        ...entry,
        status: 'undone',
        undoneAt: Date.now(),
        restoredTo: free.path
      })

      if (options.clearEmptyFolders) {
        const session = sessionById.get(entry.sessionId)
        const stopAt = session?.folderPath ?? path.dirname(entry.destinationPath)
        await pruneEmptyParents(path.dirname(entry.destinationPath), stopAt)
      }
    } catch (error) {
      failed += 1
      errors.push({ path: entry.destinationPath, message: friendlyError(error) })
    }
  }

  if (updated.length > 0) await options.journal.updateEntries(updated)

  return {
    restored,
    renamed,
    failed,
    missing,
    errors,
    entries: updated
  }
}
