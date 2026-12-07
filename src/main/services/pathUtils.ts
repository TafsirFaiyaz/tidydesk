import path from 'node:path'

export function extensionOf(name: string): string {
  const base = name.toLowerCase()
  const idx = base.lastIndexOf('.')
  if (idx <= 0 || idx === base.length - 1) return ''
  return base.slice(idx + 1)
}

export function splitExtension(name: string): { stem: string; ext: string } {
  const idx = name.lastIndexOf('.')
  if (idx <= 0) return { stem: name, ext: '' }
  return { stem: name.slice(0, idx), ext: name.slice(idx) }
}

/** Adds " (2)", " (3)", ... before the extension. */
export function withCollisionIndex(filePath: string, index: number): string {
  const { stem, ext } = splitExtension(path.basename(filePath))
  const suffix = index > 1 ? ` (${index})` : ''
  return path.join(path.dirname(filePath), `${stem}${suffix}${ext}`)
}

/**
 * Finds the first free filename starting at `desired`, avoiding both paths that
 * already exist on disk and paths reserved earlier in the same plan.
 * Comparison is case-insensitive because Windows filesystems are.
 */
export async function findFreePath(
  desired: string,
  exists: (candidate: string) => Promise<boolean> | boolean,
  reserved?: Set<string>
): Promise<{ path: string; renamed: boolean }> {
  const seen = reserved ?? new Set<string>()
  let candidate = desired
  let index = 1
  for (;;) {
    const key = normalizeKey(candidate)
    if (!seen.has(key) && !(await exists(candidate))) {
      seen.add(key)
      return { path: candidate, renamed: index > 1 }
    }
    index += 1
    candidate = withCollisionIndex(desired, index)
    if (index > 10_000) throw new Error('Unable to find a free filename')
  }
}

export function normalizeKey(filePath: string): string {
  return path.resolve(filePath).toLowerCase()
}

/** True when `child` is inside `parent` (strictly below it). */
export function isWithin(child: string, parent: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child))
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

/** True when both paths point at the same location (case-insensitive). */
export function isSamePath(a: string, b: string): boolean {
  return normalizeKey(a) === normalizeKey(b)
}

/**
 * Joins a user-provided folder name inside a root, rejecting traversal and
 * absolute paths so a rule can never escape the managed folder.
 */
export function safeJoinInside(root: string, relative: string): string {
  const cleaned = relative.replace(/^[/\\]+/, '').trim()
  const joined = path.resolve(root, cleaned)
  if (!isWithin(joined, root) && !isSamePath(joined, root)) {
    throw new Error(`Unsafe destination: ${relative}`)
  }
  return joined
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** exponent
  const digits = value >= 100 || exponent === 0 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[exponent]}`
}

export function isLockedError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException)?.code
  return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES'
}

export function friendlyError(error: unknown): string {
  const err = error as NodeJS.ErrnoException
  if (isLockedError(err)) return 'File is open in another app (locked)'
  if (err?.code === 'ENOENT') return 'File no longer exists'
  if (err?.code === 'ENOSPC') return 'Not enough disk space'
  return err?.message || String(error)
}
