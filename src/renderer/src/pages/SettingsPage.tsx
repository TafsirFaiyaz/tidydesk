import type { JSX } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Database,
  FolderCog,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Info,
  Monitor,
  Moon,
  Plus,
  Radar,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Wand2
} from 'lucide-react'
import type { FolderConfig, Settings, ThemeMode } from '@shared/types'
import { useApp } from '../state'
import { Badge, Segmented, Toggle } from '../components/ui'
import { compactPath, formatBytes } from '../utils'

const api = window.tidydesk

export function SettingsPage(): JSX.Element {
  const {
    settings,
    appInfo,
    saveSettings,
    resetSettings,
    confirm,
    toast,
    folderStats,
    go
  } = useApp()

  const [draft, setDraft] = useState<Settings | null>(settings)
  const [baseline, setBaseline] = useState<string>(() => JSON.stringify(settings))
  const [saving, setSaving] = useState(false)
  const [adding, setAdding] = useState(false)
  const lastJson = useRef(JSON.stringify(settings))

  useEffect(() => {
    const json = JSON.stringify(settings)
    if (json !== lastJson.current) {
      lastJson.current = json
      setDraft(settings)
      setBaseline(json)
    }
  }, [settings])

  const dirty = useMemo(() => JSON.stringify(draft) !== baseline, [draft, baseline])

  const persist = async (): Promise<void> => {
    if (!draft) return
    setSaving(true)
    try {
      const saved = await saveSettings(draft)
      setBaseline(JSON.stringify(saved))
      lastJson.current = JSON.stringify(saved)
      setDraft(saved)
      toast({ title: 'Settings saved', message: 'Applies to the next preview and watch run.', tone: 'success' })
    } catch (error) {
      toast({
        title: 'Could not save settings',
        message: error instanceof Error ? error.message : String(error),
        tone: 'error'
      })
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (dirty && !saving) void persist()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  if (!draft) return <div className="page" />

  const update = (patch: Partial<Settings>): void => setDraft((current) => (current ? { ...current, ...patch } : current))

  const updateFolder = (id: string, patch: Partial<FolderConfig>): void =>
    setDraft((current) =>
      current
        ? { ...current, folders: current.folders.map((folder) => (folder.id === id ? { ...folder, ...patch } : folder)) }
        : current
    )

  const addFolder = async (): Promise<void> => {
    setAdding(true)
    try {
      const picked = await api.pickFolder()
      if (!picked) return
      if (draft.folders.some((folder) => folder.path.toLowerCase() === picked.toLowerCase())) {
        toast({ title: 'That folder is already managed', tone: 'info' })
        return
      }
      const name = picked.split(/[\\/]/).filter(Boolean).pop() ?? 'Folder'
      const folder: FolderConfig = {
        id: `custom-${Date.now()}`,
        path: picked,
        label: name,
        kind: 'custom',
        enabled: true,
        includeSubfolders: false,
        watch: false,
        watchMode: 'notify',
        destinationRoot: '_Sorted'
      }
      update({ folders: [...draft.folders, folder] })
      toast({ title: `${name} added`, message: 'Save changes to start scanning it.', tone: 'success' })
    } finally {
      setAdding(false)
    }
  }

  const changeFolderPath = async (folder: FolderConfig): Promise<void> => {
    const picked = await api.pickFolder()
    if (!picked) return
    updateFolder(folder.id, { path: picked })
  }

  const removeFolder = async (folder: FolderConfig): Promise<void> => {
    const ok = await confirm({
      title: `Stop managing ${folder.label}?`,
      message:
        'TidyDesk will forget this folder and stop watching it. Files already organized stay where they are, and the timeline stays available for undo.',
      confirmLabel: 'Remove folder',
      tone: 'danger'
    })
    if (!ok) return
    update({ folders: draft.folders.filter((item) => item.id !== folder.id) })
  }

  const autoDetect = async (): Promise<void> => {
    const detected = await api.detectFolders()
    const folders = [...draft.folders]
    let added = 0
    const upsert = (path: string | null, kind: 'downloads' | 'desktop', label: string): void => {
      if (!path) return
      const existing = folders.find((folder) => folder.kind === kind)
      if (existing) {
        if (existing.path.toLowerCase() !== path.toLowerCase()) existing.path = path
        return
      }
      if (folders.some((folder) => folder.path.toLowerCase() === path.toLowerCase())) return
      folders.push({
        id: kind,
        path,
        label,
        kind,
        enabled: true,
        includeSubfolders: false,
        watch: false,
        watchMode: 'notify',
        destinationRoot: '_Sorted'
      })
      added += 1
    }
    upsert(detected.downloads, 'downloads', 'Downloads')
    upsert(detected.desktop, 'desktop', 'Desktop')
    update({ folders })
    toast({
      title: added > 0 ? `Detected ${added} folder${added === 1 ? '' : 's'}` : 'Folders refreshed',
      message: 'Remember to save changes.',
      tone: 'success'
    })
  }

  const discard = (): void => {
    if (settings) setDraft(settings)
  }

  const resetEverything = async (): Promise<void> => {
    await resetSettings()
    if (settings) setDraft(settings)
  }

  const themeOptions: { value: ThemeMode; label: string; icon: typeof Moon }[] = [
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'system', label: 'System', icon: Monitor }
  ]

  return (
    <div className="page settings-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            <FolderCog size={13} /> Local configuration
          </p>
          <h1>Make it feel like yours.</h1>
          <p className="page-sub">
            Folders, safety thresholds and appearance. Everything lives in a JSON file on this PC.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={() => void resetEverything()}>
            <RotateCcw size={15} /> Reset all
          </button>
          <button className="btn btn-primary" onClick={() => void persist()} disabled={!dirty || saving}>
            <Save size={15} /> {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </header>

      <section className="settings-section">
        <div className="settings-section-head">
          <div>
            <h2>Managed folders</h2>
            <p>Downloads and Desktop are detected automatically, including OneDrive-backed Desktops.</p>
          </div>
          <div className="settings-head-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => void autoDetect()}>
              <Wand2 size={14} /> Auto-detect
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => void addFolder()} disabled={adding}>
              <FolderPlus size={14} /> Add folder
            </button>
          </div>
        </div>

        <div className="settings-folders">
          {draft.folders.length === 0 ? (
            <div className="settings-empty">
              <FolderOpen size={22} />
              <strong>No folders yet</strong>
              <span>Use Auto-detect or add a folder to begin.</span>
            </div>
          ) : null}
          {draft.folders.map((folder) => {
            const scan = folderStats[folder.id]
            return (
              <div className={`settings-folder ${folder.enabled ? '' : 'is-disabled'}`} key={folder.id}>
                <div className="settings-folder-main">
                  <span className={`settings-folder-icon ${folder.kind}`}>
                    <FolderOpen size={18} />
                  </span>
                  <div className="settings-folder-info">
                    <div className="settings-folder-title">
                      <input
                        className="label-input"
                        value={folder.label}
                        onChange={(event) => updateFolder(folder.id, { label: event.target.value })}
                        aria-label="Folder label"
                      />
                      {folder.kind === 'downloads' || folder.kind === 'desktop' ? (
                        <Badge tone={folder.kind === 'desktop' ? 'violet' : 'green'}>{folder.kind}</Badge>
                      ) : (
                        <Badge tone="neutral">custom</Badge>
                      )}
                      {scan?.exists === false ? <Badge tone="red">missing</Badge> : null}
                    </div>
                    <div className="settings-folder-path">
                      <span title={folder.path}>{compactPath(folder.path, appInfo?.home)}</span>
                      <button className="link-btn" onClick={() => void changeFolderPath(folder)}>
                        Change
                      </button>
                    </div>
                    <div className="settings-folder-meta">
                      {scan ? `${scan.clutterFiles} loose files · ${formatBytes(scan.clutterSize)}` : 'Not scanned yet'}
                      {folder.watch ? (
                        <span className="inline-watch">
                          <Radar size={12} /> watching ({folder.watchMode})
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="settings-folder-controls">
                    <label className="switch-row">
                      <span>Enabled</span>
                      <Toggle
                        checked={folder.enabled}
                        onChange={(next) => updateFolder(folder.id, { enabled: next })}
                        label={`Enable ${folder.label}`}
                      />
                    </label>
                    <label className="switch-row">
                      <span>Subfolders</span>
                      <Toggle
                        checked={folder.includeSubfolders}
                        onChange={(next) => updateFolder(folder.id, { includeSubfolders: next })}
                        label={`Include subfolders in ${folder.label}`}
                      />
                    </label>
                  </div>
                  <button
                    className="icon-btn danger"
                    onClick={() => void removeFolder(folder)}
                    aria-label={`Remove ${folder.label}`}
                    title="Remove folder"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="settings-folder-foot">
                  <label className="inline-field small">
                    <span>Sort into</span>
                    <div className="input-prefix compact">
                      <span>{compactPath(folder.path, appInfo?.home)}\</span>
                      <input
                        value={folder.destinationRoot}
                        onChange={(event) => updateFolder(folder.id, { destinationRoot: event.target.value })}
                        placeholder="_Sorted"
                        aria-label="Destination root folder"
                      />
                    </div>
                  </label>
                  <span className="settings-folder-note">
                    <ShieldCheck size={13} /> Folders themselves are never moved
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="settings-grid">
        <div className="panel settings-card">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <ShieldCheck size={13} /> Safety
              </span>
              <h2>Guardrails</h2>
            </div>
          </div>

          <label className="setting-row">
            <div>
              <strong>Confirm large batches</strong>
              <span>Ask before organizing more than this many files.</span>
            </div>
            <div className="number-field">
              <input
                type="number"
                min={1}
                max={5000}
                value={draft.confirmThreshold}
                onChange={(event) => update({ confirmThreshold: Number(event.target.value) })}
              />
              <span>files</span>
            </div>
          </label>

          <label className="setting-row">
            <div>
              <strong>Stale partial age</strong>
              <span>Only quarantine .download / .crdownload files older than this.</span>
            </div>
            <div className="number-field">
              <input
                type="number"
                min={0}
                max={365}
                value={draft.stalePartialDays}
                onChange={(event) => update({ stalePartialDays: Number(event.target.value) })}
              />
              <span>days</span>
            </div>
          </label>

          <label className="setting-row">
            <div>
              <strong>Watch settle time</strong>
              <span>How long a new download must stay unchanged before watch mode acts.</span>
            </div>
            <div className="number-field">
              <input
                type="number"
                min={0.5}
                max={60}
                step={0.5}
                value={draft.stabilityMs / 1000}
                onChange={(event) => update({ stabilityMs: Number(event.target.value) * 1000 })}
              />
              <span>sec</span>
            </div>
          </label>

          <div className="setting-row">
            <div>
              <strong>Ignore hidden & system files</strong>
              <span>Files marked hidden or system on Windows are skipped entirely. Recommended.</span>
            </div>
            <Toggle checked={draft.ignoreHidden} onChange={(next) => update({ ignoreHidden: next })} label="Ignore hidden files" />
          </div>

          <div className="setting-row">
            <div>
              <strong>Remove empty category folders on undo</strong>
              <span>After restoring files, delete only empty folders inside the sorted destination.</span>
            </div>
            <Toggle
              checked={draft.clearEmptyFolders}
              onChange={(next) => update({ clearEmptyFolders: next })}
              label="Clear empty folders"
            />
          </div>

          <div className="setting-row">
            <div>
              <strong>Show undo toast after organizing</strong>
              <span>A quick Undo button in the corner after every run.</span>
            </div>
            <Toggle checked={draft.showUndoToast} onChange={(next) => update({ showUndoToast: next })} label="Show undo toast" />
          </div>
        </div>

        <div className="panel settings-card">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <Sparkles size={13} /> Appearance
              </span>
              <h2>Look & feel</h2>
            </div>
          </div>

          <div className="theme-picker">
            {themeOptions.map((option) => {
              const Icon = option.icon
              return (
                <button
                  key={option.value}
                  className={`theme-choice ${draft.theme === option.value ? 'is-active' : ''}`}
                  onClick={() => update({ theme: option.value })}
                >
                  <Icon size={20} />
                  <span>{option.label}</span>
                  {draft.theme === option.value ? <Check size={14} className="theme-check" /> : null}
                </button>
              )
            })}
          </div>
          <p className="fine-print">
            <Info size={13} /> Theme applies when you save. System follows Windows dark mode.
          </p>

          <div className="safety-list">
            <h3>Built-in safety</h3>
            <ul>
              <li>
                <Check size={13} /> Never moves folders
              </li>
              <li>
                <Check size={13} /> Never overwrites — uses “name (2).ext”
              </li>
              <li>
                <Check size={13} /> Never deletes files
              </li>
              <li>
                <Check size={13} /> Skips locked files and reports them
              </li>
              <li>
                <Check size={13} /> Dry-run preview before every apply
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="settings-grid">
        <div className="panel settings-card">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <Database size={13} /> Local data
              </span>
              <h2>Your journal</h2>
            </div>
          </div>
          <div className="data-row">
            <span>Journal file</span>
            <code title={appInfo?.journalPath}>{appInfo?.journalPath ?? '—'}</code>
          </div>
          <div className="data-row">
            <span>Data folder</span>
            <code title={appInfo?.dataDir}>{appInfo?.dataDir ?? '—'}</code>
          </div>
          <div className="data-row">
            <span>Version</span>
            <code>
              TidyDesk {appInfo?.version ?? '1.0.0'} · {appInfo?.platform ?? 'win32'}
            </code>
          </div>
          <div className="data-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => void api.openDataFolder()}>
              <FolderOpen size={14} /> Open data folder
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => appInfo && void api.revealPath(appInfo.journalPath)}
            >
              <HardDrive size={14} /> Show journal
            </button>
          </div>
          <p className="fine-print">
            <ShieldCheck size={13} /> Journal writes are atomic, backed up automatically, and crash-recoverable via live
            logs.
          </p>
        </div>

        <div className="panel settings-card about-card">
          <div className="about-logo">
            <Sparkles size={22} />
          </div>
          <h2>TidyDesk {appInfo?.version ?? '1.0.0'}</h2>
          <p>
            A quiet, local-first organizer for Downloads and Desktop. Visual dry-runs, an undo timeline, and absolutely
            no cloud.
          </p>
          <div className="about-links">
            <a href="https://github.com/TafsirFaiyaz/tidydesk" target="_blank" rel="noreferrer">
              GitHub repository
            </a>
            <button onClick={() => go('rules')}>Tune your rules</button>
            <button onClick={() => go('timeline')}>Open the timeline</button>
          </div>
          <div className="about-note">
            <AlertTriangle size={14} />
            <span>
              TidyDesk is intentionally conservative. It ignores folders, hidden/system files, and anything it cannot
              safely identify. You can always undo a move.
            </span>
          </div>
        </div>
      </section>

      {dirty ? (
        <div className="settings-savebar">
          <span>
            <span className="unsaved-dot" /> You have unsaved changes
          </span>
          <div>
            <button className="btn btn-ghost btn-sm" onClick={discard}>
              Discard
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => void persist()} disabled={saving}>
              <Save size={14} /> {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
