import type { JSX } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCheck,
  ChevronDown,
  FileWarning,
  FolderOpen,
  Hourglass,
  ListFilter,
  MoveRight,
  RefreshCw,
  ScanSearch,
  Search,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react'
import type { ApplyResult, FolderConfig, Plan, PlanRow } from '@shared/types'
import { useApp } from '../state'
import { CategoryIcon } from '../icons'
import { Badge, EmptyState, Modal, Spinner } from '../components/ui'
import { baseName, extLabel, formatBytes, formatNumber, formatPercent, parentName, scoreFolder } from '../utils'

const api = window.tidydesk

type Filter = 'all' | 'move' | 'conflict' | 'quarantine' | 'skip'

const PARTIAL_EXTS = new Set(['crdownload', 'download', 'partial', 'part', 'tmp', 'temp', '!ut'])

function relativeTo(full: string, root: string): string {
  const normalizedFull = full.replace(/\//g, '\\')
  const normalizedRoot = root.replace(/\/$/, '').replace(/\//g, '\\')
  if (normalizedFull.toLowerCase().startsWith(normalizedRoot.toLowerCase() + '\\')) {
    return normalizedFull.slice(normalizedRoot.length + 1)
  }
  return normalizedFull
}

export function PreviewPage(): JSX.Element {
  const {
    settings,
    folders,
    previewFolderId,
    setPreviewFolderId,
    progress,
    clearProgress,
    refresh,
    toast,
    undoSession,
    saveSettings,
    openPath,
    go
  } = useApp()

  const enabledFolders = folders.filter((folder) => folder.enabled)
  const activeFolder: FolderConfig | undefined =
    enabledFolders.find((folder) => folder.id === previewFolderId) ??
    enabledFolders.find((folder) => folder.kind === 'downloads') ??
    enabledFolders[0]

  const [plan, setPlan] = useState<Plan | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [applying, setApplying] = useState(false)
  const [applyErrors, setApplyErrors] = useState<{ path: string; message: string }[]>([])
  const [pendingConfirm, setPendingConfirm] = useState<PlanRow[] | null>(null)
  const [visibleCount, setVisibleCount] = useState(300)
  const selectAllRef = useRef<HTMLInputElement>(null)

  const load = useCallback(
    async (folderId: string) => {
      setLoading(true)
      setLoadError(null)
      try {
        const next = await api.preview(folderId)
        setPlan(next)
        setSelected(new Set())
        setVisibleCount(300)
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : String(error))
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    if (!activeFolder) {
      setPlan(null)
      return
    }
    setPreviewFolderId(activeFolder.id)
    void load(activeFolder.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFolder?.id, load])

  useEffect(() => {
    setFilter('all')
    setQuery('')
    setApplyErrors([])
  }, [activeFolder?.id])

  const movable = useMemo(() => plan?.rows.filter((row) => row.status !== 'skip') ?? [], [plan])
  const selectedRows = useMemo(() => movable.filter((row) => selected.has(row.id)), [movable, selected])
  const targetRows = selectedRows.length > 0 ? selectedRows : movable
  const targetBytes = targetRows.reduce((sum, row) => sum + row.size, 0)

  const filteredRows = useMemo(() => {
    if (!plan) return []
    const needle = query.trim().toLowerCase()
    const order: Record<string, number> = { conflict: 0, move: 1, skip: 2 }
    return plan.rows
      .filter((row) => {
        if (filter === 'move' && row.status !== 'move') return false
        if (filter === 'conflict' && row.status !== 'conflict') return false
        if (filter === 'skip' && row.status !== 'skip') return false
        if (filter === 'quarantine' && !(row.action === 'quarantine' && row.status !== 'skip')) return false
        if (!needle) return true
        return (
          row.name.toLowerCase().includes(needle) ||
          row.ext.toLowerCase().includes(needle) ||
          row.category.toLowerCase().includes(needle) ||
          row.destinationPath.toLowerCase().includes(needle)
        )
      })
      .sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || a.name.localeCompare(b.name))
  }, [plan, filter, query])

  const visibleRows = filteredRows.slice(0, visibleCount)
  const allMovableSelected = movable.length > 0 && selectedRows.length === movable.length
  const someSelected = selectedRows.length > 0 && !allMovableSelected

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected
    }
  }, [someSelected])

  const activeProgress = progress && activeFolder && progress.folderId === activeFolder.id ? progress : null
  const percent =
    activeProgress && activeProgress.total > 0
      ? Math.min(100, Math.round((activeProgress.done / activeProgress.total) * 100))
      : 0

  const toggleRow = (id: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = (): void => {
    setSelected(allMovableSelected ? new Set() : new Set(movable.map((row) => row.id)))
  }

  const runApply = async (rows: PlanRow[]): Promise<void> => {
    if (!activeFolder || rows.length === 0) return
    setApplying(true)
    setApplyErrors([])
    clearProgress()
    try {
      const result: ApplyResult = await api.apply({
        folderId: activeFolder.id,
        sourcePaths: rows.map((row) => row.sourcePath)
      })
      if (result.moved > 0) {
        toast({
          title: `Organized ${result.moved} file${result.moved === 1 ? '' : 's'}`,
          message: `${formatBytes(result.bytesMoved)} filed away${result.failed > 0 ? ` · ${result.failed} skipped due to locks or errors` : ''}`,
          tone: result.failed > 0 ? 'warning' : 'success',
          action: result.sessionId
            ? settings?.showUndoToast
              ? { label: 'Undo', onClick: () => void undoSession(result.sessionId as string, { skipConfirm: true }) }
              : undefined
            : undefined,
          duration: 9000
        })
      } else {
        toast({
          title: 'No files were moved',
          message: result.errors[0]?.message ?? 'Everything was skipped or already in place.',
          tone: result.failed > 0 ? 'warning' : 'info'
        })
      }
      if (result.errors.length > 0) {
        setApplyErrors(result.errors)
      }
      await refresh()
      await load(activeFolder.id)
    } catch (error) {
      toast({
        title: 'Organize failed',
        message: error instanceof Error ? error.message : String(error),
        tone: 'error'
      })
    } finally {
      setApplying(false)
      window.setTimeout(() => clearProgress(), 600)
    }
  }

  const requestApply = (rows: PlanRow[]): void => {
    if (!settings || rows.length === 0) return
    if (rows.length > settings.confirmThreshold) {
      setPendingConfirm(rows)
      return
    }
    void runApply(rows)
  }

  if (!activeFolder) {
    return (
      <div className="page">
        <header className="page-header">
          <div>
            <p className="eyebrow">Dry-run preview</p>
            <h1>Nothing moves until you say so.</h1>
            <p className="page-sub">Add a folder to scan it and review every planned move.</p>
          </div>
        </header>
        <div className="panel">
          <EmptyState
            icon={ScanSearch}
            title="No folders to preview"
            description="TidyDesk manages Downloads and Desktop by default. Add a folder in Settings to get started."
            action={
              <button className="btn btn-primary" onClick={() => go('settings')}>
                Open Settings
              </button>
            }
          />
        </div>
      </div>
    )
  }

  const scanScore = scoreFolder(plan?.stats)
  const partialSkipped = plan?.rows.filter((row) => row.status === 'skip' && PARTIAL_EXTS.has(row.ext)).length ?? 0
  const summary = plan?.summary

  return (
    <div className="page preview-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            <ShieldCheck size={13} /> Dry run · no files move yet
          </p>
          <h1>Nothing moves until you say so.</h1>
          <p className="page-sub">
            Review exactly how {activeFolder.label} will be organized. Conflicts are renamed, never overwritten.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={() => openPath(activeFolder.path)}>
            <FolderOpen size={15} /> Open folder
          </button>
          <button className="btn btn-ghost" onClick={() => void load(activeFolder.id)} disabled={loading || applying}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Rescan
          </button>
          <button
            className="btn btn-primary"
            disabled={targetRows.length === 0 || applying || loading}
            onClick={() => requestApply(targetRows)}
          >
            <CheckCheck size={16} /> Organize {selectedRows.length > 0 ? `selected (${targetRows.length})` : targetRows.length}
          </button>
        </div>
      </header>

      <div className="folder-tabs">
        {enabledFolders.map((folder) => {
          const stats = plan?.folderId === folder.id ? plan.stats : undefined
          const isActive = folder.id === activeFolder.id
          return (
            <button
              key={folder.id}
              className={`folder-tab ${isActive ? 'is-active' : ''}`}
              onClick={() => setPreviewFolderId(folder.id)}
            >
              <span className={`folder-tab-dot ${folder.kind}`} />
              <span>{folder.label}</span>
              <span className="folder-tab-path">{folder.path.split(/[\\/]/).slice(-2).join('\\')}</span>
              {isActive && stats ? <Badge tone="neutral">{formatNumber(stats.clutterFiles)}</Badge> : null}
            </button>
          )
        })}
      </div>

      {loadError ? (
        <div className="callout callout-error">
          <span className="callout-icon">
            <FileWarning size={20} />
          </span>
          <div className="callout-text">
            <strong>Could not scan {activeFolder.label}</strong>
            <span>{loadError}</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => void load(activeFolder.id)}>
            Try again
          </button>
        </div>
      ) : null}

      {applyErrors.length > 0 ? (
        <div className="callout callout-error dismissible">
          <span className="callout-icon">
            <AlertTriangle size={20} />
          </span>
          <div className="callout-text">
            <strong>
              {applyErrors.length} file{applyErrors.length === 1 ? '' : 's'} could not be moved
            </strong>
            <span>
              {applyErrors
                .slice(0, 2)
                .map((error) => `${baseName(error.path)}: ${error.message}`)
                .join(' · ')}
              {applyErrors.length > 2 ? ` · +${applyErrors.length - 2} more` : ''}
            </span>
          </div>
          <button className="icon-btn" aria-label="Dismiss" onClick={() => setApplyErrors([])}>
            <X size={16} />
          </button>
        </div>
      ) : null}

      {partialSkipped > 0 && !settings?.rules.find((rule) => rule.id === 'partials')?.enabled ? (
        <div className="callout callout-info">
          <span className="callout-icon">
            <Hourglass size={20} />
          </span>
          <div className="callout-text">
            <strong>{partialSkipped} partial download{partialSkipped === 1 ? '' : 's'} left alone</strong>
            <span>
              The Temp / Partials rule is off. Turning it on quarantines only stale partials — nothing is deleted.
            </span>
          </div>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (!settings) return
              void saveSettings({
                ...settings,
                rules: settings.rules.map((rule) =>
                  rule.id === 'partials' ? { ...rule, enabled: true } : rule
                )
              }).then(() => {
                toast({ title: 'Quarantine rule enabled', message: 'Rescanning with partials included…', tone: 'success' })
                void load(activeFolder.id)
              })
            }}
          >
            Enable quarantine
          </button>
        </div>
      ) : null}

      <section className="summary-grid">
        <div className="summary-card tone-teal">
          <span className="summary-label">Will move</span>
          <strong>{formatNumber(summary?.move ?? 0)}</strong>
          <span className="summary-foot">
            {formatBytes(summary?.bytesToMove ?? 0)}
            {summary?.quarantine ? ` · ${summary.quarantine} quarantined` : ''}
          </span>
        </div>
        <div className="summary-card tone-amber">
          <span className="summary-label">Conflicts</span>
          <strong>{formatNumber(summary?.conflict ?? 0)}</strong>
          <span className="summary-foot">auto-renamed, never overwritten</span>
        </div>
        <div className="summary-card tone-slate">
          <span className="summary-label">Left alone</span>
          <strong>{formatNumber(summary?.skip ?? 0)}</strong>
          <span className="summary-foot">{formatBytes(summary?.bytesSkipped ?? 0)} stays put</span>
        </div>
        <div className="summary-card tone-violet">
          <span className="summary-label">Clutter score</span>
          <strong>{scanScore.score}</strong>
          <span className="summary-foot">{scanScore.label} · {formatNumber(plan?.stats.clutterFiles ?? 0)} loose files</span>
        </div>
      </section>

      <div className="panel table-panel">
        <div className="table-toolbar">
          <div className="filter-chips">
            {(
              [
                { key: 'all', label: 'All', count: summary?.total ?? 0 },
                { key: 'move', label: 'Will move', count: summary?.move ?? 0 },
                { key: 'conflict', label: 'Conflicts', count: summary?.conflict ?? 0 },
                { key: 'quarantine', label: 'Quarantine', count: summary?.quarantine ?? 0 },
                { key: 'skip', label: 'Skipped', count: summary?.skip ?? 0 }
              ] as { key: Filter; label: string; count: number }[]
            ).map((chip) => (
              <button
                key={chip.key}
                className={`filter-chip ${filter === chip.key ? 'is-active' : ''}`}
                onClick={() => {
                  setFilter(chip.key)
                  setVisibleCount(300)
                }}
              >
                {chip.label}
                <span>{formatNumber(chip.count)}</span>
              </button>
            ))}
          </div>
          <div className="toolbar-right">
            <label className="search-box">
              <Search size={14} />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setVisibleCount(300)
                }}
                placeholder="Search files…"
                aria-label="Search files"
              />
              {query ? (
                <button className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                  <X size={13} />
                </button>
              ) : null}
            </label>
          </div>
        </div>

        {selectedRows.length > 0 ? (
          <div className="selection-bar">
            <span className="selection-count">{selectedRows.length} selected</span>
            <span className="selection-size">{formatBytes(targetBytes)}</span>
            <div className="selection-actions">
              <button className="btn btn-primary btn-sm" onClick={() => requestApply(selectedRows)} disabled={applying}>
                Organize selected
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>
                Clear
              </button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <TableSkeleton />
        ) : !plan || plan.rows.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={`${activeFolder.label} is clear`}
            description="No loose files found at the top level. New files will appear here the next time you scan."
            action={
              <button className="btn btn-ghost" onClick={() => void load(activeFolder.id)}>
                <RefreshCw size={15} /> Rescan folder
              </button>
            }
          />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon={ListFilter}
            title="No files match"
            description="Try a different filter or clear your search to see the full plan."
            action={
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setFilter('all')
                  setQuery('')
                }}
              >
                Clear filters
              </button>
            }
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="plan-table">
                <thead>
                  <tr>
                    <th className="col-check">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        checked={allMovableSelected}
                        onChange={toggleAll}
                        aria-label="Select all movable files"
                        disabled={movable.length === 0}
                      />
                    </th>
                    <th>File</th>
                    <th>Category</th>
                    <th className="col-size">Size</th>
                    <th>From</th>
                    <th>To</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => {
                    const selectable = row.status !== 'skip'
                    const isSelected = selected.has(row.id)
                    const toRelative = row.destinationPath
                      ? relativeTo(row.destinationPath, activeFolder.path)
                      : ''
                    const fromRelative = relativeTo(row.sourcePath, activeFolder.path)
                    return (
                      <tr key={row.id} className={`row-${row.status} ${isSelected ? 'is-selected' : ''}`}>
                        <td className="col-check">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={!selectable}
                            onChange={() => toggleRow(row.id)}
                            aria-label={`Select ${row.name}`}
                          />
                        </td>
                        <td>
                          <div className="file-cell">
                            <span className="file-icon" style={{ color: row.color, background: `${row.color}15` }}>
                              <CategoryIcon icon={row.icon} color={row.color} size={16} />
                            </span>
                            <div className="file-text">
                              <span className="file-name" title={row.sourcePath}>
                                {row.name}
                              </span>
                              <span className="file-meta">
                                {extLabel(row.ext)} · {row.renamed ? 'renamed copy' : row.category}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="category-tag">
                            <span className="category-dot" style={{ background: row.color }} />
                            {row.ruleName}
                          </span>
                          {row.action === 'quarantine' ? <Badge tone="amber">quarantine</Badge> : null}
                        </td>
                        <td className="col-size">{formatBytes(row.size)}</td>
                        <td>
                          <span className="path-cell" title={row.sourcePath}>
                            {parentName(fromRelative) || 'Top level'}
                          </span>
                        </td>
                        <td>
                          {row.status === 'skip' ? (
                            <span className="muted">stays put</span>
                          ) : (
                            <span className="path-cell" title={row.destinationPath}>
                              {toRelative}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="status-cell">
                            {row.status === 'skip' ? (
                              <Badge tone="outline">skipped</Badge>
                            ) : row.status === 'conflict' ? (
                              <Badge tone="amber">
                                <MoveRight size={11} /> conflict
                              </Badge>
                            ) : (
                              <Badge tone="green">
                                <ArrowRight size={11} /> will move
                              </Badge>
                            )}
                            <span className="status-reason" title={row.reason}>
                              {row.reason}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                Showing {formatNumber(visibleRows.length)} of {formatNumber(filteredRows.length)} files
                {selectedRows.length > 0 ? ` · ${formatNumber(selectedRows.length)} selected` : ''}
              </span>
              {visibleRows.length < filteredRows.length ? (
                <button className="btn btn-ghost btn-sm" onClick={() => setVisibleCount((count) => count + 500)}>
                  Show 500 more <ChevronDown size={14} />
                </button>
              ) : null}
              <span className="table-safety">
                <ShieldCheck size={13} /> Never overwrites · folders untouched
              </span>
            </div>
          </>
        )}
      </div>

      <Modal
        open={pendingConfirm !== null}
        onClose={() => setPendingConfirm(null)}
        title={`Organize ${pendingConfirm?.length ?? 0} files?`}
        subtitle={`That's above your confirmation threshold of ${settings?.confirmThreshold ?? 50} files.`}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setPendingConfirm(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              onClick={() => {
                const rows = pendingConfirm
                setPendingConfirm(null)
                if (rows) void runApply(rows)
              }}
            >
              Organize {pendingConfirm?.length ?? 0} files
            </button>
          </>
        }
      >
        <div className="confirm-summary">
          <div>
            <span>Files</span>
            <strong>{formatNumber(pendingConfirm?.length ?? 0)}</strong>
          </div>
          <div>
            <span>Size</span>
            <strong>{formatBytes((pendingConfirm ?? []).reduce((sum, row) => sum + row.size, 0))}</strong>
          </div>
          <div>
            <span>Conflicts</span>
            <strong>{(pendingConfirm ?? []).filter((row) => row.status === 'conflict').length}</strong>
          </div>
        </div>
        <p className="confirm-note">
          <ShieldCheck size={15} /> Every move is journaled and undoable from the timeline. Existing files are never
          overwritten, and no file is deleted.
        </p>
      </Modal>

      {applying || activeProgress ? (
        <div className="progress-overlay">
          <div className="progress-card">
            <div className="progress-orb">
              <ScanSearch size={24} />
              <span className="progress-pulse" />
            </div>
            <h3>{activeProgress?.phase === 'finishing' ? 'Updating your timeline…' : `Organizing ${activeFolder.label}`}</h3>
            <p className="progress-file">{activeProgress?.currentName || 'Scanning files and checking for locks…'}</p>
            <div className={`progress-bar ${activeProgress && activeProgress.total > 0 ? '' : 'is-indeterminate'}`}>
              <span style={{ width: activeProgress && activeProgress.total > 0 ? `${percent}%` : '38%' }} />
            </div>
            <div className="progress-meta">
              <span>
                {activeProgress?.done ?? 0} of {activeProgress?.total ?? '…'} files
              </span>
              <span>{formatBytes(activeProgress?.bytesDone ?? 0)} moved</span>
              <span>{percent}%</span>
            </div>
            <p className="progress-note">
              <ShieldCheck size={13} /> Never overwrites · undo anytime
            </p>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function TableSkeleton(): JSX.Element {
  return (
    <div className="table-skeleton">
      {Array.from({ length: 9 }).map((_, index) => (
        <div className="skeleton-row" key={index}>
          <span className="skeleton-box check" />
          <span className="skeleton-box wide" style={{ width: `${30 + (index % 3) * 8}%` }} />
          <span className="skeleton-box" style={{ width: '10%' }} />
          <span className="skeleton-box" style={{ width: '8%' }} />
          <span className="skeleton-box" style={{ width: '18%' }} />
        </div>
      ))}
      <div className="skeleton-loading">
        <Spinner /> Scanning folder & checking rules…
      </div>
    </div>
  )
}
