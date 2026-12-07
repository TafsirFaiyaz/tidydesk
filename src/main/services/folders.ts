import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app } from 'electron'
import type { DetectResult } from '../../shared/types'

function isDir(candidate: string | null | undefined): candidate is string {
  if (!candidate) return false
  try {
    return fs.statSync(candidate).isDirectory()
  } catch {
    return false
  }
}

function tryPath(getter: () => string): string | null {
  try {
    const value = getter()
    return isDir(value) ? path.resolve(value) : null
  } catch {
    return null
  }
}

/**
 * Auto-detects the real Downloads/Desktop folders, preferring OneDrive-backed
 * desktop locations over the legacy local Desktop.
 */
export function detectFolders(): DetectResult {
  const home = os.homedir()
  const oneDriveRoots = [
    process.env.OneDrive,
    process.env.OneDriveCommercial,
    process.env.OneDriveConsumer,
    path.join(home, 'OneDrive'),
    path.join(home, 'OneDrive - Personal')
  ].filter((value): value is string => Boolean(value))

  const desktopCandidates = [
    ...oneDriveRoots.map((root) => path.join(root, 'Desktop')),
    path.join(home, 'Desktop'),
    ...oneDriveRoots.map((root) => path.join(root, '桌面'))
  ]

  let desktop: string | null = null
  for (const candidate of desktopCandidates) {
    if (isDir(candidate)) {
      desktop = path.resolve(candidate)
      break
    }
  }
  if (!desktop) desktop = tryPath(() => app.getPath('desktop'))

  let downloads: string | null = null
  for (const candidate of [
    path.join(home, 'Downloads'),
    path.join(home, 'OneDrive', 'Downloads'),
    tryPath(() => app.getPath('downloads'))
  ]) {
    if (isDir(candidate)) {
      downloads = path.resolve(candidate)
      break
    }
  }

  return { downloads, desktop }
}

export function folderPathExists(folderPath: string): boolean {
  return isDir(folderPath)
}
