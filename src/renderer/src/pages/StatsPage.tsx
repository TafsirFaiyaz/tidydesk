import type { JSX } from 'react'
import { useMemo } from 'react'
import {
  ArrowRight,
  CalendarDays,
  ChartNoAxesColumn,
  Clock3,
  Flame,
  Hourglass,
  Layers3,
  ShieldCheck,
  Sparkles,
  Trophy,
  Undo2
} from 'lucide-react'
import { useApp } from '../state'
import { Badge } from '../components/ui'
import {
  dayLabel,
  formatBytes,
  formatNumber,
  formatPercent,
  relativeTime,
  scoreFolder,
  sessionLabel
} from '../utils'

export function StatsPage(): JSX.Element {
  const { stats, journal, settings, folderStats, go, undoSession, saveSettings, toast } = useApp()

  const days = stats?.days ?? []
  const maxDay = Math.max(1, ...days.map((day) => day.count))
  const weekTotal = days.slice(-7).reduce((sum, day) => sum + day.count, 0)
  const prevWeek = days.slice(0, 7).reduce((sum, day) => sum + day.count, 0)
  const trend = prevWeek === 0 ? (weekTotal > 0 ? 100 : 0) : Math.round(((weekTotal - prevWeek) / prevWeek) * 100)

  const maxCategory = Math.max(1, ...(stats?.topCategories.map((category) => category.count) ?? [1]))
  const biggest = stats?.biggestSession

  const folders = useMemo(
    () =>
      (settings?.folders ?? []).map((folder) => ({
        folder,
        stats: folderStats[folder.id],
        score: scoreFolder(folderStats[folder.id])
      })),
    [settings?.folders, folderStats]
  )

  const partialRule = settings?.rules.find((rule) => rule.id === 'partials')
  const totalTracked = journal.entries.length
  const restored = stats?.undoneCount ?? 0
  const undoRate = totalTracked > 0 ? (restored / totalTracked) * 100 : 0

  const enablePartials = async (): Promise<void> => {
    if (!settings || !partialRule) return
    await saveSettings({
      ...settings,
      rules: settings.rules.map((rule) => (rule.id === 'partials' ? { ...rule, enabled: true } : rule))
    })
    toast({ title: 'Quarantine rule enabled', message: 'Preview Downloads to review the partials.', tone: 'success' })
    go('preview', settings.folders.find((folder) => folder.kind === 'downloads')?.id)
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            <Flame size={13} /> {formatNumber(stats?.sessionCount ?? 0)} sessions and counting
          </p>
          <h1>Your tidy wins.</h1>
          <p className="page-sub">
            {stats?.allTimeCount
              ? `${formatBytes(stats.allTimeSize)} of files organized — that's a lot of visual noise gone.`
              : 'Organize your first batch to start collecting satisfying stats.'}
          </p>
        </div>
        <div className="header-actions">
          <button className="btn btn-primary" onClick={() => go('preview')}>
            <Sparkles size={15} /> Organize more
          </button>
        </div>
      </header>

      <section className="stat-grid">
        <div className="stat-card tone-teal">
          <span className="stat-icon">
            <Sparkles size={17} />
          </span>
          <div className="stat-body">
            <span className="stat-label">All-time files</span>
            <div className="stat-value">{formatNumber(stats?.allTimeCount ?? 0)}</div>
            <span className="stat-foot">{formatNumber(stats?.undoneCount ?? 0)} later restored</span>
          </div>
          <span className="stat-sheen" />
        </div>
        <div className="stat-card tone-blue">
          <span className="stat-icon">
            <Layers3 size={17} />
          </span>
          <div className="stat-body">
            <span className="stat-label">Space organized</span>
            <div className="stat-value">{formatBytes(stats?.allTimeSize ?? 0)}</div>
            <span className="stat-foot">zero files deleted</span>
          </div>
          <span className="stat-sheen" />
        </div>
        <div className="stat-card tone-violet">
          <span className="stat-icon">
            <CalendarDays size={17} />
          </span>
          <div className="stat-body">
            <span className="stat-label">Last 7 days</span>
            <div className="stat-value">
              {formatNumber(weekTotal)}
              <span>files</span>
            </div>
            <span className="stat-foot">
              {trend >= 0 ? '+' : ''}
              {trend}% vs. previous week
            </span>
          </div>
          <span className="stat-sheen" />
        </div>
        <div className="stat-card tone-amber">
          <span className="stat-icon">
            <Trophy size={17} />
          </span>
          <div className="stat-body">
            <span className="stat-label">Biggest session</span>
            <div className="stat-value">{formatNumber(biggest?.movedCount ?? 0)}</div>
            <span className="stat-foot">{biggest ? formatBytes(biggest.totalSize) : 'no sessions yet'}</span>
          </div>
          <span className="stat-sheen" />
        </div>
      </section>

      <section className="stats-split">
        <div className="panel chart-panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <ChartNoAxesColumn size={13} /> Two weeks
              </span>
              <h2>Organizing rhythm</h2>
            </div>
            <span className="chart-legend">
              <span className="legend-dot" /> files organized
            </span>
          </div>

          <div className="bar-chart">
            {days.map((day, index) => {
              const isToday = index === days.length - 1
              return (
                <div className={`bar-column ${isToday ? 'is-today' : ''}`} key={day.date}>
                  <div className="bar-value">{day.count > 0 ? day.count : ''}</div>
                  <div className="bar-track" title={`${dayLabel(new Date(day.date).getTime())}: ${day.count} files · ${formatBytes(day.size)}`}>
                    <span
                      className="bar-fill"
                      style={{
                        height: day.count > 0 ? `${Math.max(6, (day.count / maxDay) * 100)}%` : '0%'
                      }}
                    />
                  </div>
                  <span className="bar-label">
                    {new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(new Date(day.date))}
                  </span>
                </div>
              )
            })}
          </div>

          <div className="chart-foot">
            <div>
              <strong>{formatNumber(stats?.todayCount ?? 0)}</strong>
              <span>today</span>
            </div>
            <div>
              <strong>{formatBytes(stats?.todaySize ?? 0)}</strong>
              <span>today's size</span>
            </div>
            <div>
              <strong>{formatNumber(stats?.weekCount ?? 0)}</strong>
              <span>this week</span>
            </div>
            <div>
              <strong>{formatNumber(stats?.sessionCount ?? 0)}</strong>
              <span>sessions</span>
            </div>
          </div>
        </div>

        <div className="stats-aside">
          {biggest ? (
            <div className="panel biggest-panel">
              <span className="trophy-badge">
                <Trophy size={18} />
              </span>
              <span className="panel-kicker">Personal best</span>
              <h2>{formatNumber(biggest.movedCount)} files in one go</h2>
              <p className="panel-copy">
                {sessionLabel(biggest.startedAt)} · {biggest.folderLabel} · {formatBytes(biggest.totalSize)}
              </p>
              <div className="biggest-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => go('timeline')}>
                  <Clock3 size={14} /> View session
                </button>
                {(journal.entries.filter((entry) => entry.sessionId === biggest.id && entry.status === 'moved').length ?? 0) >
                0 ? (
                  <button className="btn btn-ghost btn-sm" onClick={() => void undoSession(biggest.id)}>
                    <Undo2 size={14} /> Undo
                  </button>
                ) : (
                  <Badge tone="outline">undone</Badge>
                )}
              </div>
            </div>
          ) : null}

          <div className={`panel insight-panel ${(stats?.stalePartials.count ?? 0) > 0 ? 'has-warning' : ''}`}>
            <span className="panel-kicker">
              <Hourglass size={13} /> Found while scanning
            </span>
            <h2>
              {formatNumber(stats?.stalePartials.count ?? 0)} stale partial
              {(stats?.stalePartials.count ?? 0) === 1 ? '' : 's'}
            </h2>
            <p className="panel-copy">
              {formatBytes(stats?.stalePartials.size ?? 0)} of incomplete downloads. Quarantine works like any other
              move — fully undoable, never deleted.
            </p>
            <button className="btn btn-ghost btn-sm" onClick={() => void enablePartials()} disabled={partialRule?.enabled}>
              {partialRule?.enabled ? 'Quarantine rule is on' : 'Enable quarantine rule'}
              {!partialRule?.enabled ? <ArrowRight size={14} /> : null}
            </button>
          </div>
        </div>
      </section>

      <section className="stats-bottom">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <Layers3 size={13} /> All time
              </span>
              <h2>Categories</h2>
            </div>
            <span className="muted small">{formatNumber(stats?.topCategories.length ?? 0)} active categories</span>
          </div>
          {(stats?.topCategories.length ?? 0) === 0 ? (
            <p className="panel-empty">No categories yet. Your first organize run fills this in.</p>
          ) : (
            <div className="stats-category-list">
              {stats?.topCategories.map((category) => (
                <div className="stats-category" key={category.category}>
                  <div className="stats-category-line">
                    <span className="category-tag">
                      <span className="category-dot" style={{ background: category.color }} />
                      {category.category}
                    </span>
                    <span>
                      {formatNumber(category.count)} files · {formatBytes(category.size)} ·{' '}
                      {formatPercent(category.count, stats.allTimeCount)}
                    </span>
                  </div>
                  <div className="category-bar">
                    <span
                      style={{
                        width: `${Math.max(3, (category.count / maxCategory) * 100)}%`,
                        background: category.color
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                <ShieldCheck size={13} /> Right now
              </span>
              <h2>Folder clutter</h2>
            </div>
            <span className="muted small">lower is better</span>
          </div>
          <div className="clutter-list">
            {folders.map(({ folder, stats: folderStat, score }) => (
              <button className="clutter-row" key={folder.id} onClick={() => go('preview', folder.id)}>
                <div className="clutter-main">
                  <div className="clutter-line">
                    <strong>{folder.label}</strong>
                    <span className={`mini-score tone-${score.tone}`}>{score.score}</span>
                  </div>
                  <div className="clutter-track">
                    <span className={`tone-${score.tone}`} style={{ width: `${Math.max(3, score.score)}%` }} />
                  </div>
                  <span className="clutter-meta">
                    {formatNumber(folderStat?.clutterFiles ?? 0)} loose files · {formatBytes(folderStat?.clutterSize ?? 0)} ·{' '}
                    {score.label}
                  </span>
                </div>
                <ArrowRight size={15} className="muted" />
              </button>
            ))}
          </div>

          <div className="undo-insight">
            <span className="undo-insight-icon">
              <Undo2 size={16} />
            </span>
            <div>
              <strong>{formatNumber(restored)} moves undone</strong>
              <span>
                {undoRate < 1 ? 'Less than 1%' : `${Math.round(undoRate)}%`} of journal entries. Nothing was ever
                overwritten.
              </span>
            </div>
          </div>
        </div>
      </section>

      <p className="timeline-note">
        <ShieldCheck size={14} /> Stats are computed locally from your undo journal. No telemetry, no cloud, no account.
      </p>
    </div>
  )
}
