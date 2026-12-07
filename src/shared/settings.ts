import { DEFAULT_RULES } from './defaults'
import type { Settings } from './types'

export const SETTINGS_VERSION = 1

export function createDefaultSettings(folders: {
  downloads: string | null
  desktop: string | null
}): Settings {
  const folderConfigs: Settings['folders'] = []

  if (folders.downloads) {
    folderConfigs.push({
      id: 'downloads',
      path: folders.downloads,
      label: 'Downloads',
      kind: 'downloads',
      enabled: true,
      includeSubfolders: false,
      watch: false,
      watchMode: 'notify',
      destinationRoot: '_Sorted'
    })
  }

  if (folders.desktop) {
    folderConfigs.push({
      id: 'desktop',
      path: folders.desktop,
      label: 'Desktop',
      kind: 'desktop',
      enabled: true,
      includeSubfolders: false,
      watch: false,
      watchMode: 'notify',
      destinationRoot: '_Sorted'
    })
  }

  return {
    version: SETTINGS_VERSION,
    theme: 'dark',

    rules: structuredClone(DEFAULT_RULES),
    folders: folderConfigs,
    confirmThreshold: 50,
    clearEmptyFolders: false,
    ignoreHidden: true,
    stalePartialDays: 7,
    stabilityMs: 3000,
    showUndoToast: true
  }
}

/** Normalize user-edited rules: lowercase extensions, no dots, unique ids. */
export function normalizeExtensions(extensions: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of extensions) {
    const ext = raw
      .trim()
      .toLowerCase()
      .replace(/^\*?\.?/, '')
      .replace(/\s+/g, '')
    if (!ext || ext.includes('/') || ext.includes('\\')) continue
    if (seen.has(ext)) continue
    seen.add(ext)
    out.push(ext)
  }
  return out
}

/** Keeps a relative folder path safely inside the managed folder. */
export function cleanRelativeFolder(input: string): string {
  return input
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment && segment !== '.' && segment !== '..')
    .join('\\')
}

export function sanitizeSettings(input: Settings): Settings {
  const rules = input.rules.map((rule, index) => {
    const name = rule.name.trim() || `Category ${index + 1}`
    return {
      ...rule,
      id: rule.id || `rule-${index}-${Date.now()}`,
      name,
      extensions: normalizeExtensions(rule.extensions),
      destination: cleanRelativeFolder(rule.destination) || cleanRelativeFolder(name) || 'Other',
      enabled: Boolean(rule.enabled),
      action: rule.action === 'quarantine' ? ('quarantine' as const) : ('move' as const)
    }
  })

  return {
    ...input,
    version: SETTINGS_VERSION,
    rules,
    confirmThreshold: Math.max(1, Math.min(5000, Math.round(input.confirmThreshold || 50))),
    stalePartialDays: Math.max(0, Math.min(365, Math.round(input.stalePartialDays))),
    stabilityMs: Math.max(500, Math.min(60_000, Math.round(input.stabilityMs || 3000))),
    folders: input.folders.map((folder) => ({
      ...folder,
      destinationRoot: cleanRelativeFolder(folder.destinationRoot) || '_Sorted',
      label: folder.label.trim() || 'Folder'
    }))
  }
}
