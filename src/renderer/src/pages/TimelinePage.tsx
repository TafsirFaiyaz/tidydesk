import type { JSX } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  Clock3,
  FolderOpen,
  History,
  Radar,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Undo2,
  X
} from 'lucide-react'
import type { JournalEntry, JournalSession } from '@shared/types'
import { useApp } from '../state'
import { Badge, EmptyState } from '../components/ui'
import { baseName, dayLabel, formatBytes, formatNumber, formatTime, relativeTime, sessionLabel } from '../utils'

type StatusFilter = 'all' | 'moved' | 'undone' | 'failed'

export function TimelinePage(): JSX.Element {
  const { journal, folders, undoSession, undoEntries, confirm, go, toast } = useApp()
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [folderFilter, setFolderFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const initialized = useRef(false)

  const sessions = useMemo(
    () => [...journal.sessions].sort((a, b) => b.startedAt - a.startedAt),
    [journal.sessions]
  )

  const entriesBySession = useMemo(() => {
    const map = new Map<string, JournalEntry[]>()
    for (const entry of journal.entries) {
      const list = map.get(entry.sessionId) ?? []
      list.push(entry)
      map.set(entry.sessionId, list)
    }
    for (const list of map.values()) list.sort((a, b) => a.timestamp - b.timestamp)
    return map
  }, [journal.entries])

  useEffect(() => {
    if (!initialized.current && sessions.length > 0) {
      initialized.current = true
      setExpanded(new Set([sessions[0].id]))
    }
  }, [sessions])

  const folderOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const folder of folders) map.set(folder.path, folder.label)
    for (const session of journal.sessions) map.set(session.folderPath, session.folderLabel)
    return [...map.entries()]
  }, [folders, journal.sessions])

  const filteredSessions = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return sessions.filter((session) => {
      if (folderFilter !== 'all' && session.folderPath !== folderFilter) return false
      const entries = entriesBySession.get(session.id) ?? []
      if (statusFilter !== 'all' && !entries.some((entry) => entry.status === statusFilter)) return false
      if (!needle) return true
      if (session.folderLabel.toLowerCase().includes(needle)) return true
      return entries.some(
        (entry) =>
          baseName(entry.sourcePath).toLowerCase().includes(needle) ||
          baseName(entry.destinationPath).toLowerCase().includes(needle) ||
          entry.category.toLowerCase().includes(needle) ||
          entry.ruleName.toLowerCase().includes(needle)
      )
    })
  }, [entriesBySession, folderFilter, query, sessions, statusFilter])

  const visibleEntries = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const map = new Map<string, JournalEntry[]>()
    for (const session of filteredSessions) {
      const entries = (entriesBySession.get(session.id) ?? []).filter((entry) => {
        if (statusFilter !== 'all' && entry.status !== statusFilter) return false
        if (!needle) return true
        return (
          baseName(entry.sourcePath).toLowerCase().includes(needle) ||
          baseName(entry.destinationPath).toLowerCase().includes(needle) ||
          entry.category.toLowerCase().includes(needle) ||
          session.folderLabel.toLowerCase().includes(needle)
        )
      })
      map.set(session.id, entries)
    }
    return map
  }, [entriesBySession, filteredSessions, query, statusFilter])

  const groups = useMemo(() => {
    const map = new Map<string, JournalSession[]>()
    for (const session of filteredSessions) {
      const label = dayLabel(session.startedAt)
      const list = map.get(label) ?? []
      list.push(session)
      map.set(label, list)
    }
    return [...map.entries()]
  }, [filteredSessions])

  const totals = useMemo(() => {
    const moved = journal.entries.filter((entry) => entry.status === 'moved' || entry.status === 'undone')
    return {
      sessions: journal.sessions.length,
      files: moved.length,
      size: moved.reduce((sum, entry) => sum + entry.size, 0),
      undoable: journal.entries.filter((entry) => entry.status === 'moved').length
    }
  }, [journal])

  const selectableEntries = useMemo(
    () =>
      [...visibleEntries.values()]
        .flat()
        .filter((entry) => entry.status === 'moved'),
    [visibleEntries]
  )

  const toggleExpanded = (sessionId: string): void => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(sessionId)) next.delete(sessionId)
      else next.add(sessionId)
      return next
    })
  }

  const toggleEntry = (entryId: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(entryId)) next.delete(entryId)
      else next.add(entryId)
      return next
    })
  }

  const undoSelected = async (): Promise<void> => {
    if (selected.size === 0) return
    if (selected.size > 5) {
      const ok = await confirm({
        title: `Restore ${selected.size} files?`,
        message: 'Each file goes back to its original location. If the original name is taken, the restored file gets a (2) suffix. Nothing is overwritten.',
        confirmLabel: 'Restore files'
      })
      if (!ok) return
    }
    const ids = [...selected]
    setSelected(new Set())
    await undoEntries(ids)
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            <ShieldCheck size={13} /> Undo journal · permanent local history
          </p>
          <h1>Every move, reversible.</h1>
          <p className="page-sub">
            Each organize session is recorded here. Restore one file, a selection, or a whole session.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn btn-primary" onClick={() => go('preview')}>
            <Sparkles size={15} /> Organize something
          </button>
        </div>
      </header>

      <section className="summary-grid">
        <div className="summary-card tone-teal">
          <span className="summary-label">Sessions</span>
          <strong>{formatNumber(totals.sessions)}</strong>
          <span className="summary-foot">manual + watch runs</span>
        </div>
        <div className="summary-card tone-blue">
          <span className="summary-label">Files organized</span>
          <strong>{formatNumber(totals.files)}</strong>
          <span className="summary-foot">{formatBytes(totals.size)} logged</span>
        </div>
        <div className="summary-card tone-violet">
          <span className="summary-label">Still undoable</span>
          <strong>{formatNumber(totals.undoable)}</strong>
          <span className="summary-foot">moves you can restore</span>
        </div>
        <div className="summary-card tone-amber">
          <span className="summary-label">Latest activity</span>
          <strong className="summary-time">
            {sessions[0] ? formatTime(sessions[0].startedAt) : '—'}
          </strong>
          <span className="summary-foot">
            {sessions[0] ? `${dayLabel(sessions[0].startedAt)} · ${sessions[0].folderLabel}` : 'no sessions yet'}
          </span>
        </div>
      </section>

      <div className="timeline-toolbar">
        <div className="filter-chips">
          <button
            className={`filter-chip ${folderFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => setFolderFilter('all')}
          >
            All folders
          </button>
          {folderOptions.map(([path, label]) => (
            <button
              key={path}
              className={`filter-chip ${folderFilter === path ? 'is-active' : ''}`}
              onClick={() => setFolderFilter(path)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <div className="filter-chips compact">
            {(['all', 'moved', 'undone', 'failed'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                className={`filter-chip ${statusFilter === status ? 'is-active' : ''}`}
                onClick={() => setStatusFilter(status)}
              >
                {status === 'all' ? 'Any status' : status}
              </button>
            ))}
          </div>
          <label className="search-box">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search moves…"
              aria-label="Search moves"
            />
            {query ? (
              <button className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                <X size={13} />
              </button>
            ) : null}
          </label>
        </div>
      </div>

      {selected.size > 0 ? (
        <div className="selection-bar timeline-selection">
          <span className="selection-count">{selected.size} selected</span>
          <span className="selection-size">ready to restore</span>
          <div className="selection-actions">
            <button className="btn btn-primary btn-sm" onClick={() => void undoSelected()}>
              <Undo2 size={14} /> Undo selected
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>
              Clear
            </button>
          </div>
        </div>
      ) : null}

      {filteredSessions.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={History}
            title={journal.sessions.length === 0 ? 'No moves yet' : 'No sessions match'}
            description={
              journal.sessions.length === 0
                ? 'Once you organize a folder, a session appears here. One click restores everything, exactly where it was.'
                : 'Try a different folder, status, or search term.'
            }
            action={
              journal.sessions.length === 0 ? (
                <button className="btn btn-primary" onClick={() => go('preview')}>
                  <Sparkles size={15} /> Preview a folder
                </button>
              ) : (
                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    setFolderFilter('all')
                    setStatusFilter('all')
                    setQuery('')
                  }}
                >
                  Clear filters
                </button>
              )
            }
          />
        </div>
      ) : (
        <div className="timeline">
          {groups.map(([day, daySessions]) => (
            <section className="timeline-day" key={day}>
              <div className="day-heading">
                <span>{day}</span>
                <span className="day-line" />
                <span className="day-count">
                  {daySessions.length} session{daySessions.length === 1 ? '' : 's'}
                </span>
              </div>
              {daySessions.map((session) => {
                const allEntries = entriesBySession.get(session.id) ?? []
                const entries = visibleEntries.get(session.id) ?? []
                const isOpen = expanded.has(session.id) || Boolean(query)
                const remaining = allEntries.filter((entry) => entry.status === 'moved').length
                return (
                  <div className={`session-card ${isOpen ? 'is-open' : ''}`} key={session.id}>
                    <div
                      className="session-head"
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleExpanded(session.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          toggleExpanded(session.id)
                        }
                      }}
                    >
                      <span className={`session-icon ${session.source === 'watch' ? 'is-watch' : ''}`}>
                        {session.source === 'watch' ? <Radar size={17} /> : <History size={17} />}
                      </span>
                      <span className="session-title">
                        <strong>
                          {sessionLabel(session.startedAt)} <span className="session-folder">· {session.folderLabel}</span>
                        </strong>
                        <span>
                          {session.movedCount} file{session.movedCount === 1 ? '' : 's'} organized ·{' '}
                          {formatBytes(session.totalSize)}
                          {session.failedCount > 0 ? ` · ${session.failedCount} failed` : ''}
                        </span>
                      </span>
                      <span className="session-badges">
                        <Badge tone={session.source === 'watch' ? 'violet' : 'green'}>
                          {session.source === 'watch' ? 'watch mode' : 'manual'}
                        </Badge>
                        {remaining === 0 ? <Badge tone="outline">all undone</Badge> : null}
                        {session.failedCount > 0 ? <Badge tone="red">{session.failedCount} failed</Badge> : null}
                        <span className="session-time" title={new Date(session.startedAt).toLocaleString()}>
                          <Clock3 size={13} /> {relativeTime(session.startedAt)}
                        </span>
                      </span>
                      <span className="session-actions">
                        {remaining > 0 ? (
                          <span
                            className="btn btn-ghost btn-xs"
                            role="button"
                            tabIndex={0}
                            onClick={(event) => {
                              event.stopPropagation()
                              void undoSession(session.id)
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault()
                                event.stopPropagation()
                                void undoSession(session.id)
                              }
                            }}
                          >
                            <Undo2 size={13} /> Undo session
                          </span>
                        ) : null}
                        <ChevronRight size={17} className="session-chevron" />
                      </span>
                    </div>

                    {isOpen ? (
                      <div className="session-body">
                        {entries.length === 0 ? (
                          <p className="session-empty">No entries match the current filter.</p>
                        ) : (
                          <div className="table-scroll">
                            <table className="entry-table">
                              <thead>
                                <tr>
                                  <th className="col-check" />
                                  <th>File</th>
                                  <th>Category</th>
                                  <th className="col-size">Size</th>
                                  <th>Restore to</th>
                                  <th>Status</th>
                                  <th className="col-actions" />
                                </tr>
                              </thead>
                              <tbody>
                                {entries.map((entry) => (
                                  <tr key={entry.id}>
                                    <td className="col-check">
                                      <input
                                        type="checkbox"
                                        checked={selected.has(entry.id)}
                                        disabled={entry.status !== 'moved'}
                                        onChange={() => toggleEntry(entry.id)}
                                        aria-label={`Select ${baseName(entry.sourcePath)}`}
                                      />
                                    </td>
                                    <td>
                                      <div className="file-cell compact">
                                        <div className="file-text">
                                          <span className="file-name" title={entry.destinationPath}>
                                            {baseName(entry.destinationPath)}
                                          </span>
                                          <span className="file-meta">
                                            {formatTime(entry.timestamp)}
                                            {baseName(entry.sourcePath) !== baseName(entry.destinationPath)
                                              ? ` · was ${baseName(entry.sourcePath)}`
                                              : ''}
                                          </span>
                                        </div>
                                      </div>
                                    </td>
                                    <td>
                                      <span className="category-tag">
                                        <span className="category-dot" style={{ background: categoryColor(entry) }} />
                                        {entry.category}
                                      </span>
                                    </td>
                                    <td className="col-size">{formatBytes(entry.size)}</td>
                                    <td>
                                      <span className="path-cell" title={entry.status === 'undone' ? entry.restoredTo : entry.sourcePath}>
                                        {entry.status === 'undone'
                                          ? baseName(entry.restoredTo ?? entry.sourcePath)
                                          : baseName(entry.sourcePath)}
                                      </span>
                                    </td>
                                    <td>
                                      <div className="status-cell">
                                        {entry.status === 'undone' ? (
                                          <Badge tone="outline">undone</Badge>
                                        ) : entry.status === 'failed' ? (
                                          <Badge tone="red">failed</Badge>
                                        ) : (
                                          <Badge tone="green">moved</Badge>
                                        )}
                                        {entry.error ? <span className="status-reason">{entry.error}</span> : null}
                                        {entry.status === 'undone' && entry.undoneAt ? (
                                          <span className="status-reason">restored {relativeTime(entry.undoneAt)}</span>
                                        ) : null}
                                      </div>
                                    </td>
                                    <td className="col-actions">
                                      {entry.status === 'moved' ? (
                                        <button
                                          className="icon-btn"
                                          title="Undo this move"
                                          onClick={() => void undoEntries([entry.id])}
                                        >
                                          <RotateCcw size={14} />
                                        </button>
                                      ) : (
                                        <span className="row-done">—</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        <div className="session-foot">
                          <span>
                            Session {session.id.slice(0, 8)} · {allEntries.length} journal entries
                          </span>
                          <button className="link-btn" onClick={() => void undoSession(session.id)} disabled={remaining === 0}>
                            <Undo2 size={13} /> Restore all remaining
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </section>
          ))}
        </div>
      )}

      <p className="timeline-note">
        <ShieldCheck size={14} /> The journal lives only on this PC. Undo never overwrites — if a name is taken, a
        numbered copy is created.
      </p>
    </div>
  )
}

function categoryColor(entry: JournalEntry): string {
  const colors: Record<string, string> = {
    Images: '#34d399',
    Documents: '#60a5fa',
    Spreadsheets: '#4ade80',
    Presentations: '#fbbf24',
    Archives: '#f472b6',
    Installers: '#a78bfa',
    Audio: '#22d3ee',
    Video: '#fb7185',
    Code: '#818cf8',
    Data: '#2dd4bf',
    Ebooks: '#f59e0b',
    Fonts: '#c084fc',
    Shortcuts: '#94a3b8',
    'Temp / Partials': '#f97316',
    'Build Artifacts': '#64748b',
    Other: '#7c8399'
  }
  return colors[entry.category] ?? '#7c8399'
}
