import fs from 'node:fs/promises'
import path from 'node:path'
import type { Settings } from '../../shared/types'
import { createDefaultSettings, sanitizeSettings } from '../../shared/settings'

export class SettingsStore {
  private readonly filePath: string
  private readonly defaults: () => Settings

  constructor(dataDir: string, defaults: () => Settings) {
    this.filePath = path.join(dataDir, 'settings.json')
    this.defaults = defaults
  }

  get path(): string {
    return this.filePath
  }

  async load(): Promise<Settings> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as Settings
      return sanitizeSettings(this.mergeDefaults(parsed))
    } catch {
      const settings = this.defaults()
      await this.save(settings)
      return settings
    }
  }

  async save(input: Settings): Promise<Settings> {
    const settings = sanitizeSettings(input)
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    const temp = `${this.filePath}.tmp`
    await fs.writeFile(temp, JSON.stringify(settings, null, 2), 'utf8')
    await fs.rename(temp, this.filePath)
    return settings
  }

  async reset(): Promise<Settings> {
    const settings = this.defaults()
    return this.save(settings)
  }

  /** Preserve user edits while filling in fields added by newer versions. */
  private mergeDefaults(parsed: Partial<Settings>): Settings {
    const defaults = this.defaults()
    return {
      ...defaults,
      ...parsed,
      rules: Array.isArray(parsed.rules) && parsed.rules.length > 0 ? parsed.rules : defaults.rules,
      folders: Array.isArray(parsed.folders) ? parsed.folders : defaults.folders
    }
  }
}

export { createDefaultSettings }
