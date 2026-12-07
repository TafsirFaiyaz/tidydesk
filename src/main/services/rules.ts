import { IGNORED_FILE_NAMES, PARTIAL_EXTENSIONS } from '../../shared/defaults'
import type { Rule, ScannedFile } from '../../shared/types'
import { extensionOf } from './pathUtils'

/**
 * First enabled rule wins. A rule with an empty extension list only matches
 * when enabled, which is how the opt-in "Other" catch-all works.
 */
export function matchRule(ext: string, rules: Rule[]): Rule | null {
  const normalized = ext.toLowerCase().replace(/^\./, '')
  for (const rule of rules) {
    if (!rule.enabled) continue
    if (rule.extensions.length === 0) return rule
    if (rule.extensions.includes(normalized)) return rule
  }
  return null
}

export function isIgnoredSystemFile(name: string): boolean {
  const lower = name.toLowerCase()
  return IGNORED_FILE_NAMES.has(lower) || lower.startsWith('~$')
}

export function isPartialFile(name: string): boolean {
  return PARTIAL_EXTENSIONS.has(extensionOf(name))
}

/** Why a single file should be left completely alone (or null). */
export function hardSkipReason(file: ScannedFile, ignoreHidden: boolean): string | null {
  if (ignoreHidden && (file.hidden || file.system)) {
    return file.system ? 'System file — never touched' : 'Hidden file — never touched'
  }
  if (isIgnoredSystemFile(file.name)) return 'System file — left in place'
  if (!file.name.includes('.')) return 'No file extension'
  return null
}
