import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_RULES } from '../src/shared/defaults'
import { createDefaultSettings, normalizeExtensions, sanitizeSettings } from '../src/shared/settings'
import { matchRule, isIgnoredSystemFile, isPartialFile } from '../src/main/services/rules'
import { buildPlan } from '../src/main/services/planner'
import type { PlanRow, ScannedFile } from '../src/shared/types'
import { extensionOf, findFreePath, isWithin, safeJoinInside } from '../src/main/services/pathUtils'
import { executePlan } from '../src/main/services/executor'
import { undoEntries } from '../src/main/services/undo'
import { JournalStore } from '../src/main/services/journal'
import { computeJournalStats } from '../src/main/services/stats'
import type { Plan } from '../src/shared/types'

const NOW = Date.UTC(2026, 11, 7, 12, 0, 0)
let tempDir = ''
let journal: JournalStore

function file(name: string, mtimeMs = NOW - 30 * 86_400_000): ScannedFile {
  return {
    path: path.join(tempDir, name),
    name,
    ext: extensionOf(name),
    size: 1024,
    mtimeMs,
    hidden: false,
    system: false
  }
}

async function writeFile(name: string, content = 'x'): Promise<string> {
  const full = path.join(tempDir, name)
  await fs.writeFile(full, content)
  return full
}

async function makePlan(): Promise<{ plan: Plan; folder: string }> {
  const folder = tempDir
  const files: ScannedFile[] = []
  for (const name of ['photo.PNG', 'notes.pdf', 'setup.exe', 'script.ts', 'mystery.xyz']) {
    const stat = await fs.stat(await writeFile(name, `content:${name}`))
    files.push({
      path: path.join(folder, name),
      name,
      ext: extensionOf(name),
      size: stat.size,
      mtimeMs: NOW,
      hidden: false,
      system: false
    })
  }
  const built = await buildPlan(files, {
    folderId: 'downloads',
    folderPath: folder,
    folderLabel: 'Downloads',
    destinationRoot: '_Sorted',
    rules: DEFAULT_RULES,
    ignoreHidden: true,
    stalePartialDays: 7,
    exists: async (candidate) => {
      try {
        await fs.access(candidate)
        return true
      } catch {
        return false
      }
    },
    now: NOW
  })
  return {
    folder,
    plan: {
      id: 'plan-1',
      folderId: 'downloads',
      folderPath: folder,
      folderLabel: 'Downloads',
      destinationRoot: path.join(folder, '_Sorted'),
      createdAt: NOW,
      rows: built.rows,
      summary: built.summary,
      stats: {
        path: folder,
        exists: true,
        fileCount: files.length,
        folderCount: 0,
        totalSize: 0,
        topTypes: [],
        clutterFiles: files.length,
        clutterSize: 0,
        scannedAt: NOW
      }
    }
  }
}

beforeEach(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tidydesk-test-'))
  journal = new JournalStore(path.join(tempDir, '.journal'))
  await journal.init()
})

afterEach(async () => {
  await fs.rm(tempDir, { recursive: true, force: true })
})

describe('rule matching', () => {
  it('matches default categories case-insensitively', () => {
    expect(matchRule('PNG', DEFAULT_RULES)?.name).toBe('Images')
    expect(matchRule('.pdf', DEFAULT_RULES)?.name).toBe('Documents')
    expect(matchRule('tsx', DEFAULT_RULES)?.name).toBe('Code')
    expect(matchRule('sqlite3', DEFAULT_RULES)?.name).toBe('Data')
    expect(matchRule('woff2', DEFAULT_RULES)?.name).toBe('Fonts')
  })

  it('leaves disabled rules off, including partials', () => {
    expect(matchRule('download', DEFAULT_RULES)).toBeNull()
    expect(matchRule('crdownload', DEFAULT_RULES)).toBeNull()
    expect(matchRule('aux', DEFAULT_RULES)).toBeNull()
    expect(matchRule('lnk', DEFAULT_RULES)).toBeNull()
    expect(matchRule('xyz', DEFAULT_RULES)).toBeNull()
  })

  it('honours rule order so the first enabled rule wins', () => {
    const rules = [
      { ...DEFAULT_RULES.find((rule) => rule.id === 'images')!, id: 'first', name: 'First', extensions: ['pdf'] },
      DEFAULT_RULES.find((rule) => rule.id === 'documents')!
    ]
    expect(matchRule('pdf', rules)).toMatchObject({ id: 'first' })
  })

  it('treats an enabled catch-all as a match for anything', () => {
    const other = { ...DEFAULT_RULES.find((rule) => rule.id === 'other')!, enabled: true }
    expect(matchRule('anything', [other])?.name).toBe('Other')
  })

  it('recognises partial and system files', () => {
    expect(isPartialFile('setup.exe.crdownload')).toBe(true)
    expect(isPartialFile('thing.download')).toBe(true)
    expect(isPartialFile('photo.png')).toBe(false)
    expect(isIgnoredSystemFile('desktop.ini')).toBe(true)
    expect(isIgnoredSystemFile('Thumbs.db')).toBe(true)
    expect(isIgnoredSystemFile('~$notes.docx')).toBe(true)
    expect(isIgnoredSystemFile('notes.docx')).toBe(false)
  })
})

describe('path utilities and collisions', () => {
  it('finds free names with (2), (3) suffixes', async () => {
    const existing = new Set([path.join(tempDir, 'photo.png'), path.join(tempDir, 'photo (2).png')])
    const result = await findFreePath(
      path.join(tempDir, 'photo.png'),
      (candidate) => existing.has(candidate),
      new Set([path.join(tempDir, 'photo (3).png').toLowerCase()])
    )
    expect(result.path.endsWith('photo (4).png')).toBe(true)
    expect(result.renamed).toBe(true)
  })

  it('is case-insensitive on Windows-style paths', async () => {
    const desired = path.join(tempDir, 'Photo.PNG')
    const reserved = new Set([desired.toLowerCase()])
    const result = await findFreePath(desired, () => false, reserved)
    expect(result.path).toBe(path.join(tempDir, 'Photo (2).PNG'))
  })

  it('detects nested paths and refuses traversal', () => {
    expect(isWithin(path.join(tempDir, 'a', 'b.txt'), tempDir)).toBe(true)
    expect(isWithin(tempDir, tempDir)).toBe(false)
    expect(() => safeJoinInside(tempDir, '../escape')).toThrow(/Unsafe destination/)
    expect(safeJoinInside(tempDir, 'Images')).toBe(path.join(tempDir, 'Images'))
  })

  it('normalises user-typed extensions', () => {
    expect(normalizeExtensions([' .JPG ', '*.png', 'png', 'jpeg', '', 'a/b', 'tar.gz'])).toEqual([
      'jpg',
      'png',
      'jpeg',
      'tar.gz'
    ])
  })

  it('sanitises traversal in destination roots', () => {
    const settings = createDefaultSettings({ downloads: tempDir, desktop: null })
    settings.folders[0].destinationRoot = '../Outside'
    const clean = sanitizeSettings(settings)
    expect(clean.folders[0].destinationRoot).not.toContain('..')
  })
})

describe('dry-run planner', () => {
  it('plans moves without touching the filesystem', async () => {
    const files = [file('photo.png'), file('notes.pdf')]
    const result = await buildPlan(files, {
      folderId: 'downloads',
      folderPath: tempDir,
      folderLabel: 'Downloads',
      destinationRoot: '_Sorted',
      rules: DEFAULT_RULES,
      ignoreHidden: true,
      stalePartialDays: 7,
      exists: async () => false,
      now: NOW
    })
    expect(result.summary.move).toBe(2)
    expect(result.summary.skip).toBe(0)
    expect(result.rows.find((row) => row.name === 'photo.png')?.destinationPath).toBe(
      path.join(tempDir, '_Sorted', 'Images', 'photo.png')
    )
    expect((await fs.readdir(tempDir)).filter((name) => !name.startsWith('.'))).toEqual([])
  })

  it('marks collisions as conflicts and renames within the plan', async () => {
    await fs.mkdir(path.join(tempDir, '_Sorted', 'Images'), { recursive: true })
    await fs.writeFile(path.join(tempDir, '_Sorted', 'Images', 'photo.png'), 'already here')
    const files = [file('photo.png')]
    const result = await buildPlan(files, {
      folderId: 'downloads',
      folderPath: tempDir,
      folderLabel: 'Downloads',
      destinationRoot: '_Sorted',
      rules: DEFAULT_RULES,
      ignoreHidden: true,
      stalePartialDays: 7,
      exists: async (candidate) => {
        try {
          await fs.access(candidate)
          return true
        } catch {
          return false
        }
      },
      now: NOW
    })
    expect(result.summary.move).toBe(1)
    expect(result.summary.conflict).toBe(1)
    expect(result.rows[0].status).toBe('conflict')
    expect(result.rows[0].destinationPath).toContain('photo (2).png')
  })

  it('avoids two source files claiming the same destination name', async () => {
    const first = file('report.pdf')
    const second = { ...file('report.pdf'), path: path.join(tempDir, 'sub', 'report.pdf') }
    const result = await buildPlan([first, second], {
      folderId: 'd',
      folderPath: tempDir,
      folderLabel: 'Downloads',
      destinationRoot: '_Sorted',
      rules: DEFAULT_RULES,
      ignoreHidden: true,
      stalePartialDays: 7,
      exists: async () => false,
      now: NOW
    })
    expect(result.rows[0].destinationPath).not.toBe(result.rows[1].destinationPath)
  })

  it('skips hidden files, unmatched files and recent partials', async () => {
    const files = [
      { ...file('secret.png'), hidden: true },
      file('unknown.xyz'),
      file('active.crdownload', NOW - 60_000)
    ]
    const rules = DEFAULT_RULES.map((rule) => (rule.id === 'partials' ? { ...rule, enabled: true } : rule))
    const result = await buildPlan(files, {
      folderId: 'd',
      folderPath: tempDir,
      folderLabel: 'Downloads',
      destinationRoot: '_Sorted',
      rules,
      ignoreHidden: true,
      stalePartialDays: 7,
      exists: async () => false,
      now: NOW
    })
    expect(result.summary.move).toBe(0)
    expect(result.summary.skip).toBe(3)
    expect(result.rows.find((row) => row.name === 'active.crdownload')?.reason).toContain('Recent partial')
  })

  it('quarantines stale partials when the rule is enabled', async () => {
    const rules = DEFAULT_RULES.map((rule) => (rule.id === 'partials' ? { ...rule, enabled: true } : rule))
    const result = await buildPlan([file('old.download', NOW - 10 * 86_400_000)], {
      folderId: 'd',
      folderPath: tempDir,
      folderLabel: 'Downloads',
      destinationRoot: '_Sorted',
      rules,
      ignoreHidden: true,
      stalePartialDays: 7,
      exists: async () => false,
      now: NOW
    })
    expect(result.rows[0].status).toBe('move')
    expect(result.rows[0].action).toBe('quarantine')
    expect(result.rows[0].destinationPath).toContain('_Quarantine')
  })
})

describe('execute + undo', () => {
  it('moves files, journals them and restores on undo', async () => {
    const { plan } = await makePlan()
    const result = await executePlan(plan, { journal, managedFolderPath: tempDir })
    expect(result.moved).toBe(4)
    expect(result.failed).toBe(0)

    await expect(fs.access(path.join(tempDir, '_Sorted', 'Images', 'photo.PNG'))).resolves.toBeUndefined()
    await expect(fs.access(path.join(tempDir, '_Sorted', 'Documents', 'notes.pdf'))).resolves.toBeUndefined()
    await expect(fs.access(path.join(tempDir, 'mystery.xyz'))).resolves.toBeUndefined()

    const data = await journal.getData()
    const movedEntries = data.entries.filter((entry) => entry.status === 'moved')
    expect(movedEntries).toHaveLength(4)

    const undo = await undoEntries(movedEntries.map((entry) => entry.id), {
      journal,
      clearEmptyFolders: true
    })
    expect(undo.restored).toBe(4)
    expect(undo.failed).toBe(0)
    await expect(fs.access(path.join(tempDir, 'photo.PNG'))).resolves.toBeUndefined()
    await expect(fs.access(path.join(tempDir, '_Sorted', 'Images'))).rejects.toThrow()

    const after = await journal.getData()
    expect(after.entries.every((entry) => entry.status === 'undone')).toBe(true)
  })

  it('never overwrites: both apply and undo pick numbered names', async () => {
    await fs.mkdir(path.join(tempDir, '_Sorted', 'Images'), { recursive: true })
    await writeFile(path.join('_Sorted', 'Images', 'photo.png'), 'existing destination')
    const source = await writeFile('photo.png', 'new source')

    const files: ScannedFile[] = [
      {
        path: source,
        name: 'photo.png',
        ext: 'png',
        size: 10,
        mtimeMs: NOW,
        hidden: false,
        system: false
      }
    ]
    const built = await buildPlan(files, {
      folderId: 'd',
      folderPath: tempDir,
      folderLabel: 'Downloads',
      destinationRoot: '_Sorted',
      rules: DEFAULT_RULES,
      ignoreHidden: true,
      stalePartialDays: 7,
      exists: async (candidate) => {
        try {
          await fs.access(candidate)
          return true
        } catch {
          return false
        }
      },
      now: NOW
    })
    const plan: Plan = {
      id: 'p',
      folderId: 'd',
      folderPath: tempDir,
      folderLabel: 'Downloads',
      destinationRoot: path.join(tempDir, '_Sorted'),
      createdAt: NOW,
      rows: built.rows,
      summary: built.summary,
      stats: { path: tempDir, exists: true, fileCount: 1, folderCount: 0, totalSize: 10, topTypes: [], clutterFiles: 1, clutterSize: 10, scannedAt: NOW }
    }
    const result = await executePlan(plan, { journal, managedFolderPath: tempDir })
    expect(result.moved).toBe(1)
    expect(await fs.readFile(path.join(tempDir, '_Sorted', 'Images', 'photo (2).png'), 'utf8')).toBe('new source')
    expect(await fs.readFile(path.join(tempDir, '_Sorted', 'Images', 'photo.png'), 'utf8')).toBe('existing destination')

    // Recreate the original name, then undo — the restored file must not replace it.
    await fs.writeFile(path.join(tempDir, 'photo.png'), 'recreated original')
    const entry = result.entries[0]
    const undo = await undoEntries([entry.id], { journal, clearEmptyFolders: false })
    expect(undo.restored).toBe(1)
    expect(undo.renamed).toBe(1)
    expect(undo.entries[0].restoredTo).toContain('photo (2).png')
    expect(await fs.readFile(path.join(tempDir, 'photo.png'), 'utf8')).toBe('recreated original')
  })

  it('keeps folders untouched even when they share a file extension', async () => {
    await fs.mkdir(path.join(tempDir, 'project.folder'))
    const { plan } = await makePlan()
    const result = await executePlan(plan, { journal, managedFolderPath: tempDir })
    expect(result.moved).toBe(4)
    await expect(fs.stat(path.join(tempDir, 'project.folder'))).resolves.toBeInstanceOf(Object)
  })
})

describe('journal', () => {
  it('recovers an interrupted live session', async () => {
    const dataDir = path.join(tempDir, 'recovery')
    const store = new JournalStore(dataDir)
    await store.init()
    const sessionId = 'session-crash'
    await fs.mkdir(path.join(dataDir, 'journal-pending'), { recursive: true })
    const header = {
      id: sessionId,
      folderPath: tempDir,
      folderLabel: 'Downloads',
      startedAt: NOW,
      finishedAt: NOW,
      movedCount: 0,
      failedCount: 0,
      totalSize: 0,
      source: 'manual'
    }
    const entry = {
      id: 'entry-1',
      sessionId,
      timestamp: NOW,
      sourcePath: path.join(tempDir, 'a.pdf'),
      destinationPath: path.join(tempDir, '_Sorted', 'Documents', 'a.pdf'),
      size: 500,
      ruleId: 'documents',
      ruleName: 'Documents',
      category: 'Documents',
      action: 'move',
      status: 'moved'
    }
    await fs.writeFile(
      path.join(dataDir, 'journal-pending', `${sessionId}.jsonl`),
      `${JSON.stringify({ kind: 'session', session: header })}\n${JSON.stringify({ kind: 'entry', entry })}\n`,
      'utf8'
    )

    const reopened = new JournalStore(dataDir)
    await reopened.init()
    const data = await reopened.getData()
    expect(data.sessions).toHaveLength(1)
    expect(data.entries).toHaveLength(1)
    expect(data.sessions[0].movedCount).toBe(1)
    expect(data.sessions[0].totalSize).toBe(500)
  })

  it('computes today/week/all-time stats and category buckets', async () => {
    const data = {
      version: 1 as const,
      sessions: [
        {
          id: 's1',
          folderPath: tempDir,
          folderLabel: 'Downloads',
          startedAt: NOW,
          finishedAt: NOW,
          movedCount: 2,
          failedCount: 0,
          totalSize: 300,
          source: 'manual' as const
        }
      ],
      entries: [
        {
          id: 'e1',
          sessionId: 's1',
          timestamp: NOW,
          sourcePath: 'a.jpg',
          destinationPath: 'Images/a.jpg',
          size: 100,
          ruleId: 'images',
          ruleName: 'Images',
          category: 'Images',
          action: 'move' as const,
          status: 'moved' as const
        },
        {
          id: 'e2',
          sessionId: 's1',
          timestamp: NOW - 2 * 86_400_000,
          sourcePath: 'b.pdf',
          destinationPath: 'Documents/b.pdf',
          size: 200,
          ruleId: 'documents',
          ruleName: 'Documents',
          category: 'Documents',
          action: 'move' as const,
          status: 'moved' as const
        }
      ]
    }
    const stats = computeJournalStats(data, DEFAULT_RULES, NOW)
    expect(stats.todayCount).toBe(1)
    expect(stats.weekCount).toBe(2)
    expect(stats.allTimeCount).toBe(2)
    expect(stats.allTimeSize).toBe(300)
    expect(stats.topCategories[0].category).toBe('Documents')
    expect(stats.topCategories.map((category) => category.category)).toContain('Images')
    expect(stats.days).toHaveLength(14)
  })
})
