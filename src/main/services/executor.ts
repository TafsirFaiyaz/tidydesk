import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  ApplyProgress,
  ApplyResult,
  FolderStats,
  JournalEntry,
  JournalSession,
  Plan,
  PlanRow
} from '../../shared/types'
import { moveFile, pathExists } from './fsOps'
import { JournalStore } from './journal'
import { findFreePath, friendlyError, isWithin } from './pathUtils'

export interface ExecuteOptions {
  journal: JournalStore
  selectedPaths?: string[]
  source?: 'manual' | 'watch'
  onProgress?: (progress: ApplyProgress) => void
  /** Guard used for extra safety: destinations must stay inside this folder. */
  managedFolderPath: string
}

/** Rows that are actually movable (conflicts included — renamed, never overwritten). */
export function movableRows(plan: Plan, selectedPaths?: string[]): PlanRow[] {
  const selected = selectedPaths ? new Set(selectedPaths.map((p) => p.toLowerCase())) : null
  return plan.rows.filter((row) => {
    if (row.status === 'skip') return false
    if (selected && !selected.has(row.sourcePath.toLowerCase())) return false
    return Boolean(row.destinationPath)
  })
}

export async function executePlan(plan: Plan, options: ExecuteOptions): Promise<ApplyResult> {
  const rows = movableRows(plan, options.selectedPaths)
  if (rows.length === 0) {
    return {
      sessionId: null,
      moved: 0,
      failed: 0,
      skipped: 0,
      bytesMoved: 0,
      errors: [],
      entries: []
    }
  }

  const session: JournalSession = {
    id: randomUUID(),
    folderPath: plan.folderPath,
    folderLabel: plan.folderLabel,
    startedAt: Date.now(),
    finishedAt: Date.now(),
    movedCount: 0,
    failedCount: 0,
    totalSize: 0,
    source: options.source ?? 'manual'
  }

  await options.journal.beginLive(session)

  const entries: JournalEntry[] = []
  const errors: { path: string; message: string }[] = []
  let moved = 0
  let failed = 0
  let bytesMoved = 0
  let lastReport = 0

  const report = (currentName: string, force = false): void => {
    const now = Date.now()
    if (!force && now - lastReport < 60) return
    lastReport = now
    options.onProgress?.({
      done: moved + failed,
      total: rows.length,
      currentName,
      bytesDone: bytesMoved,
      phase: 'moving'
    })
  }

  for (const row of rows) {
    const timestamp = Date.now()
    try {
      const stat = await fs.stat(row.sourcePath)
      if (!stat.isFile()) throw new Error('Not a regular file (folders are never moved)')

      if (!isWithin(row.sourcePath, options.managedFolderPath)) {
        throw new Error('Source is outside the managed folder — refusing to move')
      }

      // Re-check at execution time: the world may have changed since preview.
      let destination = row.destinationPath
      if (!isWithin(destination, options.managedFolderPath)) {
        throw new Error('Destination is outside the managed folder — refusing to move')
      }
      const free = await findFreePath(destination, pathExists)
      destination = free.path

      await moveFile(row.sourcePath, destination)
      moved += 1
      bytesMoved += stat.size

      const entry: JournalEntry = {
        id: randomUUID(),
        sessionId: session.id,
        timestamp,
        sourcePath: row.sourcePath,
        destinationPath: destination,
        size: stat.size,
        ruleId: row.ruleId ?? 'other',
        ruleName: row.ruleName,
        category: row.category,
        action: row.action,
        status: 'moved'
      }
      entries.push(entry)
      await options.journal.appendLive(entry)
      report(row.name)
    } catch (error) {
      failed += 1
      const message = friendlyError(error)
      errors.push({ path: row.sourcePath, message })
      const entry: JournalEntry = {
        id: randomUUID(),
        sessionId: session.id,
        timestamp,
        sourcePath: row.sourcePath,
        destinationPath: row.destinationPath,
        size: row.size,
        ruleId: row.ruleId ?? 'other',
        ruleName: row.ruleName,
        category: row.category,
        action: row.action,
        status: 'failed',
        error: message
      }
      entries.push(entry)
      await options.journal.appendLive(entry)
      report(row.name)
    }
  }

  session.finishedAt = Date.now()
  session.movedCount = moved
  session.failedCount = failed
  session.totalSize = bytesMoved

  options.onProgress?.({
    done: rows.length,
    total: rows.length,
    currentName: '',
    bytesDone: bytesMoved,
    phase: 'finishing'
  })

  await options.journal.finishLive(session, entries)

  return {
    sessionId: session.id,
    moved,
    failed,
    skipped: plan.rows.length - rows.length,
    bytesMoved,
    errors,
    entries
  }
}

export function planStatsFromRows(plan: Plan): FolderStats {
  return plan.stats
}

export function destinationCategoryName(row: PlanRow): string {
  return path.basename(path.dirname(row.destinationPath))
}
