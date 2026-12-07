import type {
  CategoryBucket,
  DayBucket,
  JournalData,
  JournalEntry,
  JournalSession,
  Rule,
  StatsPayload
} from '../../shared/types'

export function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function localDateKey(timestamp: number): string {
  const date = new Date(timestamp)
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

const MOVED_STATUSES = new Set(['moved', 'undone'])

/**
 * Journal statistics. "Organized" counts files that were moved at some point,
 * even if they were later restored; undone moves get their own counter.
 */
export function computeJournalStats(
  data: JournalData,
  rules: Rule[],
  now = Date.now()
): Omit<StatsPayload, 'stalePartials'> {
  const todayStart = startOfLocalDay(now)
  const weekStart = todayStart - 6 * 86_400_000
  const moved = data.entries.filter((entry) => MOVED_STATUSES.has(entry.status))

  let todayCount = 0
  let todaySize = 0
  let weekCount = 0
  let weekSize = 0
  let allTimeSize = 0

  const dayBuckets = new Map<string, DayBucket>()
  for (let offset = 13; offset >= 0; offset -= 1) {
    const key = localDateKey(now - offset * 86_400_000)
    dayBuckets.set(key, { date: key, count: 0, size: 0 })
  }

  for (const entry of moved) {
    allTimeSize += entry.size
    if (entry.timestamp >= todayStart) {
      todayCount += 1
      todaySize += entry.size
    }
    if (entry.timestamp >= weekStart) {
      weekCount += 1
      weekSize += entry.size
    }
    const bucket = dayBuckets.get(localDateKey(entry.timestamp))
    if (bucket) {
      bucket.count += 1
      bucket.size += entry.size
    }
  }

  const colorByRule = new Map(rules.map((rule) => [rule.id, rule.color]))
  const categoryMap = new Map<string, CategoryBucket>()
  for (const entry of moved) {
    const bucket =
      categoryMap.get(entry.category) ??
      ({
        category: entry.category,
        color: colorByRule.get(entry.ruleId) ?? '#7c8399',
        count: 0,
        size: 0
      } satisfies CategoryBucket)
    bucket.count += 1
    bucket.size += entry.size
    categoryMap.set(entry.category, bucket)
  }

  const biggestSession = [...data.sessions].sort(
    (a, b) => b.totalSize - a.totalSize || b.movedCount - a.movedCount
  )[0] ?? null

  const undoneCount = data.entries.filter((entry) => entry.status === 'undone').length

  return {
    todayCount,
    todaySize,
    weekCount,
    weekSize,
    allTimeCount: moved.length,
    allTimeSize,
    undoneCount,
    biggestSession,
    sessionCount: data.sessions.length,
    topCategories: [...categoryMap.values()]
      .sort((a, b) => b.count - a.count || b.size - a.size)
      .slice(0, 6),
    days: [...dayBuckets.values()]
  }
}

export function entriesForSession(data: JournalData, sessionId: string): JournalEntry[] {
  return data.entries.filter((entry) => entry.sessionId === sessionId)
}

export function sortedSessions(data: JournalData): JournalSession[] {
  return [...data.sessions].sort((a, b) => b.startedAt - a.startedAt)
}
