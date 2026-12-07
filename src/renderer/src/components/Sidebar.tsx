import type { JSX } from 'react'
import {
  LayoutDashboard,
  ScanSearch,
  History,
  SlidersHorizontal,
  ChartNoAxesColumn,
  Settings2,
  Sparkles,
  ShieldCheck,
  Radar
} from 'lucide-react'
import { useApp } from '../state'
import type { Page } from '../state'

const NAV: { page: Page; label: string; icon: typeof LayoutDashboard; section: string }[] = [
  { page: 'overview', label: 'Overview', icon: LayoutDashboard, section: 'Workspace' },
  { page: 'preview', label: 'Preview', icon: ScanSearch, section: 'Workspace' },
  { page: 'timeline', label: 'Timeline', icon: History, section: 'Workspace' },
  { page: 'rules', label: 'Rules', icon: SlidersHorizontal, section: 'Configure' },
  { page: 'stats', label: 'Stats', icon: ChartNoAxesColumn, section: 'Configure' },
  { page: 'settings', label: 'Settings', icon: Settings2, section: 'Configure' }
]

export function Sidebar(): JSX.Element {
  const { page, go, settings, stats, appInfo, watcherStatus } = useApp()
  const running = watcherStatus.filter((status) => status.running).length
  const folderCount = settings?.folders.filter((folder) => folder.enabled).length ?? 0

  return (
    <aside className="sidebar">
      <button className="brand" onClick={() => go('overview')}>
        <span className="brand-mark">
          <Sparkles size={18} />
        </span>
        <span className="brand-text">
          <strong>TidyDesk</strong>
          <span>local-first organizer</span>
        </span>
      </button>

      <nav className="nav">
        {['Workspace', 'Configure'].map((section) => (
          <div className="nav-section" key={section}>
            <span className="nav-label">{section}</span>
            {NAV.filter((item) => item.section === section).map((item) => {
              const Icon = item.icon
              const active = page === item.page
              return (
                <button
                  key={item.page}
                  className={`nav-item ${active ? 'is-active' : ''}`}
                  onClick={() => go(item.page)}
                >
                  <Icon size={17} strokeWidth={1.9} />
                  <span>{item.label}</span>
                  {item.page === 'timeline' && (stats?.todayCount ?? 0) > 0 ? (
                    <span className="nav-count">{stats?.todayCount}</span>
                  ) : null}
                  {item.page === 'overview' && folderCount > 0 ? (
                    <span className="nav-count subtle">{folderCount}</span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className={`watch-pill ${running > 0 ? 'is-running' : ''}`}>
          {running > 0 ? <Radar size={14} /> : <ShieldCheck size={14} />}
          <span>{running > 0 ? `Watching ${running} folder${running === 1 ? '' : 's'}` : 'Watch mode off'}</span>
          {running > 0 ? <span className="pulse-dot" /> : null}
        </div>
        <div className="local-note">
          <span>100% local · no cloud</span>
          <span>v{appInfo?.version ?? '1.0.0'}</span>
        </div>
      </div>
    </aside>
  )
}
