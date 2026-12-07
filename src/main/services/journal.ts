import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { JournalData, JournalEntry, JournalSession } from '../../shared/types'

interface LiveHeader {
  kind: 'session'
  session: JournalSession
}

interface LiveEntry {
  kind: 'entry'
  entry: JournalEntry
}

type LiveLine = LiveHeader | LiveEntry

/**
 * JSON-backed journal. Writes are atomic (temp file + rename) and every move in
 * an active session is first appended to a live .jsonl file, so a crash can be
 * recovered into a valid undo history on next launch.
 */
export class JournalStore {
  private data: JournalData = { version: 1, sessions: [], entries: [] }
  private readonly journalPath: string
  private readonly pendingDir: string
  private loaded = false
  private chain: Promise<unknown> = Promise.resolve()
  private livePath: string | null = null

  constructor(dataDir: string) {
    this.journalPath = path.join(dataDir, 'journal.json')
    this.pendingDir = path.join(dataDir, 'journal-pending')
  }

  get paths(): { journalPath: string; dataDir: string } {
    return { journalPath: this.journalPath, dataDir: path.dirname(this.journalPath) }
  }

  async init(): Promise<void> {
    if (this.loaded) return
    await fs.mkdir(this.pendingDir, { recursive: true })
    try {
      const raw = await fs.readFile(this.journalPath, 'utf8')
      const parsed = JSON.parse(raw) as Partial<JournalData>
      this.data = {
        version: 1,
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        entries: Array.isArray(parsed.entries) ? parsed.entries : []
      }
    } catch {
      this.data = { version: 1, sessions: [], entries: [] }
    }
    this.loaded = true
    await this.recoverPending()
  }

  /** Merge orphaned live sessions left by a crash or forced quit. */
  private async recoverPending(): Promise<void> {
    let names: string[] = []
    try {
      names = await fs.readdir(this.pendingDir)
    } catch {
      return
    }
    let recovered = 0
    for (const name of names) {
      if (!name.endsWith('.jsonl')) continue
      const filePath = path.join(this.pendingDir, name)
      try {
        const content = await fs.readFile(filePath, 'utf8')
        const lines = content.split(/\r?\n/).filter(Boolean)
        let header: JournalSession | null = null
        const entries: JournalEntry[] = []
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line) as LiveLine
            if (parsed.kind === 'session') header = parsed.session
            else if (parsed.kind === 'entry') entries.push(parsed.entry)
          } catch {
            // Ignore a torn last line.
          }
        }
        if (header) {
          const moved = entries.filter((entry) => entry.status === 'moved')
          const failed = entries.filter((entry) => entry.status === 'failed')
          const session: JournalSession = {
            ...header,
            finishedAt: entries.at(-1)?.timestamp ?? header.finishedAt,
            movedCount: moved.length,
            failedCount: failed.length,
            totalSize: moved.reduce((sum, entry) => sum + entry.size, 0)
          }
          this.upsertSession(session)
          for (const entry of entries) this.upsertEntry(entry)
          recovered += 1
        }
      } catch {
        // Corrupt live file — leave it alone for inspection.
      }
      await fs.rm(filePath, { force: true }).catch(() => undefined)
    }
    if (recovered > 0) await this.save()
  }

  async getData(): Promise<JournalData> {
    await this.init()
    return structuredClone(this.data)
  }

  async beginLive(session: JournalSession): Promise<void> {
    await fs.mkdir(this.pendingDir, { recursive: true })
    this.livePath = path.join(this.pendingDir, `${session.id}.jsonl`)
    const header: LiveHeader = { kind: 'session', session }
    await fs.writeFile(this.livePath, `${JSON.stringify(header)}\n`, 'utf8')
  }

  async appendLive(entry: JournalEntry): Promise<void> {
    if (!this.livePath) return
    const line: LiveEntry = { kind: 'entry', entry }
    await fs.appendFile(this.livePath, `${JSON.stringify(line)}\n`, 'utf8')
  }

  async finishLive(session: JournalSession, entries: JournalEntry[]): Promise<void> {
    this.upsertSession(session)
    for (const entry of entries) this.upsertEntry(entry)
    await this.save()
    if (this.livePath) {
      await fs.rm(this.livePath, { force: true }).catch(() => undefined)
      this.livePath = null
    }
  }

  async updateEntries(updated: JournalEntry[]): Promise<void> {
    for (const entry of updated) this.upsertEntry(entry)
    // Keep per-session undone counters accurate.
    for (const session of this.data.sessions) {
      session.undoneCount = this.data.entries.filter(
        (entry) => entry.sessionId === session.id && entry.status === 'undone'
      ).length
    }
    await this.save()
  }

  async reset(): Promise<void> {
    this.data = { version: 1, sessions: [], entries: [] }
    await this.save()
  }

  private upsertSession(session: JournalSession): void {
    const index = this.data.sessions.findIndex((item) => item.id === session.id)
    if (index >= 0) this.data.sessions[index] = session
    else this.data.sessions.push(session)
  }

  private upsertEntry(entry: JournalEntry): void {
    const index = this.data.entries.findIndex((item) => item.id === entry.id)
    if (index >= 0) this.data.entries[index] = entry
    else this.data.entries.push(entry)
  }

  private save(): Promise<void> {
    const snapshot = JSON.stringify(this.data, null, 2)
    const task = async (): Promise<void> => {
      await fs.mkdir(path.dirname(this.journalPath), { recursive: true })
      const temp = `${this.journalPath}.tmp`
      await fs.writeFile(temp, snapshot, 'utf8')
      try {
        await fs.copyFile(this.journalPath, `${this.journalPath}.bak`)
      } catch {
        // First write has no previous journal.
      }
      await fs.rename(temp, this.journalPath)
    }
    this.chain = this.chain.then(task, task)
    return this.chain as Promise<void>
  }
}

export const journalTestUtils = { randomUUID }
