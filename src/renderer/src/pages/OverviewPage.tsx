import type { JSX, ReactNode } from 'react'
import { useMemo } from 'react'
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  ChevronRight,
  Clock3,
  Eye,
  FolderClosed,
  FolderOpen,
  HardDrive,
  History,
  Hourglass,
  Layers3,
  Radar,
  ScanSearch,
  Settings2,
  ShieldCheck,
  Sparkles,
  Undo2,
  Zap
} from 'lucide-react'
import type { FolderConfig, FolderStats } from '@shared/types'
import { useApp } from '../state'
import { CategoryIcon } from '../icons'
import { Badge, ScoreRing, Segmented, Toggle } from '../components/ui'
import {
  compactPath,
  extLabel,
  formatBytes,
  formatNumber,
  formatTime,
  greeting,
  relativeTime,
  scoreFolder,
  sessionLabel
} from '../utils'

export function OverviewPage(): JSX.Element {
  const {
    settings,
    stats,
    journal,
    folderStats,
    watcherStatus,
    appInfo,
    go,
    setWatch,
    saveSettings,
    toast,
    openPath,
    undoSession
  } = useApp()

  if (!settings) return <div className="page" />

  const folders = settings.folders.filter((folder) => folder.enabled)
  const scans = folders.map((folder) => folderStats[folder.id]).filter((value): value is FolderStats => Boolean(value?.exists))
  const totalLoose = scans.reduce((sum, scan) => sum + scan.clutterFiles, 0)
  const totalLooseSize = scans.reduce((sum, scan) => sum + scan.clutterSize, 0)
  const combinedScore = scoreFolder({
    path: '',
    exists: true,
    fileCount: totalLoose,
    folderCount: 0,
    totalSize: totalLooseSize,
    topTypes: [],
    clutterFiles: totalLoose,
    clutterSize: totalLooseSize,
    scannedAt: Date.now()
  })

  const partialRule = settings.rules.find((rule) => rule.id === 'partials')
  const downloadsFolder = folders.find((folder) => folder.kind === 'downloads') ?? folders[0]
  const recentSessions = [...journal.sessions].sort((a, b) => b.startedAt - a.startedAt).slice(0, 4)
  const enabledWatchers = watcherStatus.filter((status) => status.running).length

  const moveableSessions = useMemo(
    () =>
      recentSessions.map((session) => ({
        session,
        remaining: journal.entries.filter((entry) => entry.sessionId === session.id && entry.status === 'moved').length
      })),
    [journal.entries, recentSessions]
  )

  const enablePartials = async (): Promise<void> => {
    if (!partialRule) return
    await saveSettings({
      ...settings,
      rules: settings.rules.map((rule) => (rule.id === 'partials' ? { ...rule, enabled: true } : rule))
    })
    toast({
      title: 'Quarantine rule enabled',
      message: 'Nothing has moved yet — the preview shows the stale partials first.',
      tone: 'success'
    })
    go('preview', downloadsFolder?.id)
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            <span className="live-dot" /> {greeting()}
          </p>
          <h1>Your desk, quietly in order.</h1>
          <p className="page-sub">
            {totalLoose > 0
              ? `${formatNumber(totalLoose)} loose files (${formatBytes(totalLooseSize)}) are waiting across ${folders.length} managed folder${folders.length === 1 ? '' : 's'}.`
              : 'Every managed folder looks clear. New files will show up here.'}
          </p>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={() => go('settings')}>
            <Settings2 size={15} /> Manage folders
          </button>
          <button
            className="btn btn-primary"
            onClick={() => go('preview', downloadsFolder?.id)}
            disabled={!downloadsFolder}
          >
            <ScanSearch size={16} /> Preview changes
          </button>
        </div>
      </header>

      <section className="stat-grid">
        <StatCard
          icon={<Sparkles size={17} />}
          label="Organized today"
          value={formatNumber(stats?.todayCount ?? 0)}
          unit="files"
          foot={formatBytes(stats?.todaySize ?? 0)}
          tone="teal"
        />
        <StatCard
          icon={<CalendarDays size={17} />}
          label="This week"
          value={formatNumber(stats?.weekCount ?? 0)}
          unit="files"
          foot={`${formatBytes(stats?.weekSize ?? 0)} tidied`}
          tone="blue"
        />
        <StatCard
          icon={<Layers3 size={17} />}
          label="All time"
          value={formatNumber(stats?.allTimeCount ?? 0)}
          unit="files"
          foot={`${formatNumber(stats?.sessionCount ?? 0)} sessions · ${formatNumber(stats?.undoneCount ?? 0)} undone`}
          tone="violet"
        />
        <StatCard
          icon={<HardDrive size={17} />}
          label="Space organized"
          value={formatBytes(stats?.allTimeSize ?? 0)}
          foot="Zero bytes deleted — ever"
          tone="amber"
        />
      </section>

      <section className="overview-split">
        <div className="panel hero-panel">
          <div className="hero-glow" />
          <div className="hero-main">
            <div>
              <span className="pill-soft">
                <GaugeMark /> Clutter score
              </span>
              <div className="hero-number">
                {formatNumber(totalLoose)}
                <span>loose files</span>
              </div>
              <p className="hero-copy">
                {formatBytes(totalLooseSize)} of unfiled downloads and desktop files. Preview shows every move before it
                happens.
              </p>
              <div className="hero-actions">
                <button className="btn btn-primary" onClick={() => go('preview', downloadsFolder?.id)} disabled={!downloadsFolder}>
                  Review what will move <ArrowRight size={15} />
                </button>
                <span className="hero-note">
                  <ShieldCheck size={14} /> Dry-run first
                </span>
              </div>
            </div>
            <ScoreRing score={combinedScore.score} label={combinedScore.label} tone={combinedScore.tone} size={128} />
          </div>
          <div className="score-breakdown">
            {folders.map((folder) => {
              const scan = folderStats[folder.id]
              const score = scoreFolder(scan)
              return (
                <button key={folder.id} className="score-row" onClick={() => go('preview', folder.id)}>
                  <span className="score-row-icon" style={{ color: folder.kind === 'downloads' ? '#5eead4' : '#a5b4fc' }}>
                    <FolderClosed size={15} />
                  </span>
                  <span className="score-row-label">{folder.label}</span>
                  <span className="score-row-value">
                    {scan?.exists === false ? 'missing' : `${formatNumber(scan?.clutterFiles ?? 0)} loose`}
                  </span>
                  <span className={`mini-score tone-${score.tone}`}>{score.score}</span>
                  <ChevronRight size={14} className="muted" />
                </button>
              )
            })}
          </div>
        </div>

        <div className="panel watch-panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <Radar size={13} /> Always-on desk
              </span>
              <h2>Watch mode</h2>
            </div>
            <span className={`status-dot ${enabledWatchers > 0 ? 'is-live' : ''}`}>
              {enabledWatchers > 0 ? `${enabledWatchers} live` : 'Paused'}
            </span>
          </div>
          <p className="panel-copy">
            New files are picked up after they settle. Notify me first, or auto-organize with full undo.
          </p>

          <div className="watch-list">
            {folders.map((folder) => {
              const status = watcherStatus.find((item) => item.folderId === folder.id)
              return (
                <div className={`watch-item ${folder.watch ? 'is-on' : ''}`} key={folder.id}>
                  <div className="watch-item-head">
                    <span className={`watch-icon ${folder.watch ? 'is-on' : ''}`}>
                      {folder.watch ? <Zap size={14} /> : <BellRing size={14} />}
                    </span>
                    <div className="watch-item-title">
                      <strong>{folder.label}</strong>
                      <span>
                        {!folder.watch
                          ? 'Not watching'
                          : folder.watchMode === 'auto'
                            ? 'Auto-organizing new files'
                            : 'Notifying about new files'}
                        {status?.pending ? ` · ${status.pending} settling` : ''}
                      </span>
                    </div>
                    <Toggle
                      checked={folder.watch}
                      onChange={(next) => void setWatch(folder.id, next, folder.watchMode)}
                      label={`Watch ${folder.label}`}
                    />
                  </div>
                  {folder.watch ? (
                    <Segmented
                      value={folder.watchMode}
                      onChange={(mode) => void setWatch(folder.id, true, mode)}
                      options={[
                        { value: 'notify', label: 'Notify only', icon: BellRing },
                        { value: 'auto', label: 'Auto-sort', icon: Zap }
                      ]}
                    />
                  ) : null}
                </div>
              )
            })}
          </div>
          <p className="fine-print">
            <Clock3 size={13} /> Watches run while TidyDesk is open. Partial downloads wait until they are stable.
          </p>
        </div>
      </section>

      {stats && stats.stalePartials.count > 0 ? (
        <section className={`callout ${partialRule?.enabled ? 'callout-info' : 'callout-warn'}`}>
          <span className="callout-icon">
            <Hourglass size={20} />
          </span>
          <div className="callout-text">
            <strong>
              {formatNumber(stats.stalePartials.count)} stale partial download{stats.stalePartials.count === 1 ? '' : 's'} ·{' '}
              {formatBytes(stats.stalePartials.size)}
            </strong>
            <span>
              {partialRule?.enabled
                ? 'The quarantine rule is on. Preview to move them safely into _Sorted/_Quarantine.'
                : 'These look abandoned. Turn on the quarantine rule to tuck them away — they are never deleted.'}
            </span>
          </div>
          <div className="callout-actions">
            {!partialRule?.enabled ? (
              <button className="btn btn-ghost btn-sm" onClick={() => void enablePartials()}>
                Enable quarantine
              </button>
            ) : null}
            <button className="btn btn-primary btn-sm" onClick={() => go('preview', downloadsFolder?.id)}>
              Review files
            </button>
          </div>
        </section>
      ) : null}

      <section className="section">
        <div className="section-heading">
          <div>
            <h2>Managed folders</h2>
            <p>Top-level files only by default. Folders are never moved.</p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => go('settings')}>
            <Settings2 size={14} /> Add or edit
          </button>
        </div>
        <div className="folder-grid">
          {folders.map((folder) => (
            <FolderCard
              key={folder.id}
              folder={folder}
              stats={folderStats[folder.id]}
              home={appInfo?.home}
              onPreview={() => go('preview', folder.id)}
              onOpen={() => openPath(folder.path)}
              onWatch={(next) => void setWatch(folder.id, next, folder.watchMode)}
              onFix={() => go('settings')}
            />
          ))}
          {folders.length === 0 ? (
            <button className="folder-card add-folder" onClick={() => go('settings')}>
              <FolderOpen size={26} />
              <strong>Add your first folder</strong>
              <span>Downloads and Desktop are detected automatically.</span>
            </button>
          ) : null}
        </div>
      </section>

      <section className="overview-bottom">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <History size={13} /> Journal
              </span>
              <h2>Recent sessions</h2>
            </div>
            <button className="link-btn" onClick={() => go('timeline')}>
              Full timeline <ArrowRight size={13} />
            </button>
          </div>
          {moveableSessions.length === 0 ? (
            <div className="mini-empty">
              <Sparkles size={22} />
              <strong>No sessions yet</strong>
              <span>Your first preview + organize run will appear here with one-click undo.</span>
            </div>
          ) : (
            <div className="activity-list">
              {moveableSessions.map(({ session, remaining }) => (
                <div className="activity-row" key={session.id}>
                  <span className="activity-icon">
                    <History size={15} />
                  </span>
                  <div className="activity-main">
                    <strong>
                      {sessionLabel(session.startedAt)} · {session.folderLabel}
                    </strong>
                    <span>
                      {session.movedCount} file{session.movedCount === 1 ? '' : 's'} · {formatBytes(session.totalSize)} ·{' '}
                      {relativeTime(session.startedAt)}
                    </span>
                  </div>
                  <Badge tone={session.source === 'watch' ? 'violet' : 'green'}>
                    {session.source === 'watch' ? 'watch' : 'manual'}
                  </Badge>
                  {remaining > 0 ? (
                    <button
                      className="btn btn-ghost btn-xs"
                      onClick={() => void undoSession(session.id)}
                      title="Undo this session"
                    >
                      <Undo2 size={13} /> Undo
                    </button>
                  ) : (
                    <Badge tone="outline">undone</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <Sparkles size={13} /> Where things go
              </span>
              <h2>Top categories</h2>
            </div>
            <button className="link-btn" onClick={() => go('stats')}>
              All stats <ArrowRight size={13} />
            </button>
          </div>
          {(stats?.topCategories.length ?? 0) === 0 ? (
            <div className="mini-empty">
              <Layers3 size={22} />
              <strong>Nothing sorted yet</strong>
              <span>Categories fill up as you organize. Every file is logged.</span>
            </div>
          ) : (
            <div className="category-list">
              {stats?.topCategories.slice(0, 5).map((category) => {
                const max = stats.topCategories[0]?.count || 1
                return (
                  <div className="category-row" key={category.category}>
                    <span className="category-dot" style={{ background: category.color }} />
                    <div className="category-main">
                      <div className="category-line">
                        <strong>{category.category}</strong>
                        <span>
                          {category.count} · {formatBytes(category.size)}
                        </span>
                      </div>
                      <div className="category-bar">
                        <span
                          style={{
                            width: `${Math.max(4, (category.count / max) * 100)}%`,
                            background: category.color
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function StatCard({
  icon,
  label,
  value,
  unit,
  foot,
  tone
}: {
  icon: ReactNode
  label: string
  value: string
  unit?: string
  foot: string
  tone: 'teal' | 'blue' | 'violet' | 'amber'
}): JSX.Element {
  return (
    <div className={`stat-card tone-${tone}`}>
      <span className="stat-icon">{icon}</span>
      <div className="stat-body">
        <span className="stat-label">{label}</span>
        <div className="stat-value">
          {value}
          {unit ? <span>{unit}</span> : null}
        </div>
        <span className="stat-foot">{foot}</span>
      </div>
      <span className="stat-sheen" />
    </div>
  )
}

function FolderCard({
  folder,
  stats,
  home,
  onPreview,
  onOpen,
  onWatch,
  onFix
}: {
  folder: FolderConfig
  stats?: FolderStats
  home?: string
  onPreview: () => void
  onOpen: () => void
  onWatch: (next: boolean) => void
  onFix: () => void
}): JSX.Element {
  const score = scoreFolder(stats)
  const accent = folder.kind === 'downloads' ? '#5eead4' : folder.kind === 'desktop' ? '#a5b4fc' : '#f0abfc'
  const missing = stats?.exists === false

  return (
    <div className={`folder-card ${missing ? 'is-missing' : ''}`}>
      <div className="folder-card-head">
        <span className="folder-badge" style={{ color: accent, background: `${accent}16` }}>
          <FolderClosed size={19} />
        </span>
        <div className="folder-title">
          <div className="folder-title-line">
            <h3>{folder.label}</h3>
            {folder.watch ? (
              <span className="live-tag">
                <span className="pulse-dot" /> {folder.watchMode === 'auto' ? 'auto' : 'watching'}
              </span>
            ) : null}
          </div>
          <span className="folder-path" title={folder.path}>
            {compactPath(folder.path, home)}
          </span>
        </div>
        {stats?.exists === false ? (
          <Badge tone="red">missing</Badge>
        ) : (
          <span className={`score-chip tone-${score.tone}`}>{score.score}</span>
        )}
      </div>

      {missing ? (
        <div className="folder-missing">
          <span>This folder no longer exists at that path.</span>
          <button className="btn btn-ghost btn-xs" onClick={onFix}>
            Update in Settings
          </button>
        </div>
      ) : (
        <>
          <div className="folder-metrics">
            <div>
              <strong>{stats ? formatNumber(stats.clutterFiles) : '—'}</strong>
              <span>loose files</span>
            </div>
            <div>
              <strong>{stats ? formatBytes(stats.clutterSize) : '—'}</strong>
              <span>waiting</span>
            </div>
            <div>
              <strong>{stats ? formatNumber(stats.folderCount) : '—'}</strong>
              <span>folders</span>
            </div>
          </div>

          <div className="type-chips">
            {(stats?.topTypes ?? []).slice(0, 4).map((type) => (
              <span className="type-chip" key={type.ext} title={`${type.count} files · ${formatBytes(type.size)}`}>
                {extLabel(type.ext)} <b>{type.count}</b>
              </span>
            ))}
            {(stats?.topTypes.length ?? 0) > 4 ? (
              <span className="type-chip ghost">+{(stats?.topTypes.length ?? 0) - 4}</span>
            ) : null}
            {(stats?.topTypes.length ?? 0) === 0 ? <span className="type-chip ghost">no loose files</span> : null}
          </div>
        </>
      )}

      <div className="folder-card-foot">
        <button className="btn btn-primary btn-sm" onClick={onPreview} disabled={missing}>
          <Eye size={14} /> Preview
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onOpen}>
          <FolderOpen size={14} /> Open
        </button>
        <label className="watch-toggle">
          <span>{folder.watch ? 'Watch on' : 'Watch'}</span>
          <Toggle checked={folder.watch} onChange={onWatch} label={`Watch ${folder.label}`} />
        </label>
      </div>
    </div>
  )
}

function GaugeMark(): JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
      <path d="m13.4 12.6 3.6-3.6" />
      <path d="M3 12a9 9 0 0 1 18 0" />
    </svg>
  )
}
