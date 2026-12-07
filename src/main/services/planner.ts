import path from 'node:path'
import type { FolderStats, PlanRow, PlanSummary, Rule, ScannedFile } from '../../shared/types'
import { isPartialFile, hardSkipReason, matchRule } from './rules'
import { extensionOf } from './pathUtils'
import { findFreePath, isSamePath, isWithin, safeJoinInside } from './pathUtils'

export interface PlannerOptions {
  folderId: string
  folderPath: string
  folderLabel: string
  destinationRoot: string
  rules: Rule[]
  ignoreHidden: boolean
  stalePartialDays: number
  /** Injectable for tests; defaults to fs.access. */
  exists: (candidate: string) => Promise<boolean>
  now?: number
}

export interface BuildPlanResult {
  rows: PlanRow[]
  summary: PlanSummary
  destinationRootPath: string
}

export function emptySummary(): PlanSummary {
  return {
    total: 0,
    move: 0,
    skip: 0,
    conflict: 0,
    quarantine: 0,
    bytesToMove: 0,
    bytesSkipped: 0
  }
}

function makeRow(file: ScannedFile, rule: Rule | null, destinationPath: string): PlanRow {
  return {
    id: file.path,
    sourcePath: file.path,
    name: file.name,
    ext: file.ext,
    size: file.size,
    mtimeMs: file.mtimeMs,
    ruleId: rule?.id ?? null,
    ruleName: rule?.name ?? 'Unmatched',
    category: rule?.name ?? 'Unmatched',
    action: rule?.action ?? 'move',
    destinationPath,
    status: 'skip',
    reason: '',
    renamed: false,
    color: rule?.color ?? '#7c8399',
    icon: rule?.icon ?? 'layers'
  }
}

/**
 * Builds a dry-run plan. This function never touches the filesystem other than
 * through the injected `exists` probe; no file is ever moved.
 */
export async function buildPlan(files: ScannedFile[], options: PlannerOptions): Promise<BuildPlanResult> {
  const now = options.now ?? Date.now()
  const destinationRootPath = safeJoinInside(options.folderPath, options.destinationRoot)
  const reserved = new Set<string>()
  const rows: PlanRow[] = []

  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))

  for (const file of sorted) {
    const rule = matchRule(file.ext || extensionOf(file.name), options.rules)
    const destDir = rule ? safeJoinInside(destinationRootPath, rule.destination) : ''
    const initialDest = destDir ? path.join(destDir, file.name) : ''
    const row = makeRow(file, rule, initialDest)

    if (isWithin(file.path, destinationRootPath)) {
      row.reason = 'Already inside the sorted folder'
      rows.push(row)
      continue
    }

    const hardSkip = hardSkipReason(file, options.ignoreHidden)
    if (hardSkip) {
      row.reason = hardSkip
      rows.push(row)
      continue
    }

    if (!rule) {
      row.reason = 'No enabled rule — left in place'
      rows.push(row)
      continue
    }

    if (isPartialFile(file.name)) {
      const ageDays = Math.max(0, (now - file.mtimeMs) / 86_400_000)
      if (ageDays < options.stalePartialDays) {
        const hours = Math.max(1, Math.round(ageDays * 24))
        row.reason =
          options.stalePartialDays > 0
            ? `Recent partial (${hours}h old) — waiting for ${options.stalePartialDays}d`
            : `Recent partial (${hours}h old) — waiting for it to settle`
        row.status = 'skip'
        row.destinationPath = ''
        rows.push(row)
        continue
      }
    }

    if (!destDir) {
      row.reason = 'Rule has no destination'
      rows.push(row)
      continue
    }

    if (isSamePath(path.dirname(file.path), destDir)) {
      row.reason = 'Already filed in this category'
      row.destinationPath = file.path
      rows.push(row)
      continue
    }

    const free = await findFreePath(initialDest, options.exists, reserved)
    row.destinationPath = free.path
    row.renamed = free.renamed

    if (free.renamed) {
      row.status = 'conflict'
      row.reason = `Name already taken — will save as “${path.basename(free.path)}”`
    } else {
      row.status = 'move'
      row.reason =
        rule.action === 'quarantine' ? 'Stale partial — moved to quarantine' : `Matches ${rule.name} rule`
    }
    rows.push(row)
  }

  const summary = summarize(rows)
  return { rows, summary, destinationRootPath }
}

export function summarize(rows: PlanRow[]): PlanSummary {
  const summary = emptySummary()
  summary.total = rows.length
  for (const row of rows) {
    if (row.status === 'skip') {
      summary.skip += 1
      summary.bytesSkipped += row.size
      continue
    }
    summary.move += 1
    summary.bytesToMove += row.size
    if (row.status === 'conflict') summary.conflict += 1
    if (row.action === 'quarantine') summary.quarantine += 1
  }
  return summary
}

export function emptyFolderStats(folderPath: string, exists = false): FolderStats {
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
