import type { JSX } from 'react'
import { useApp } from './state'
import { Sidebar } from './components/Sidebar'
import { OverviewPage } from './pages/OverviewPage'
import { PreviewPage } from './pages/PreviewPage'
import { TimelinePage } from './pages/TimelinePage'
import { RulesPage } from './pages/RulesPage'
import { StatsPage } from './pages/StatsPage'
import { SettingsPage } from './pages/SettingsPage'

function Splash(): JSX.Element {
  return (
    <div className="splash">
      <div className="splash-orbit">
        <span className="splash-ring" />
        <span className="splash-ring delay" />
        <span className="splash-logo">✦</span>
      </div>
      <h1>TidyDesk</h1>
      <p>Waking up your desk…</p>
    </div>
  )
}

export default function App(): JSX.Element {
  const { loading, settings, page } = useApp()

  if (loading || !settings) return <Splash />

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main-content" key={page}>
        {page === 'overview' ? <OverviewPage /> : null}
        {page === 'preview' ? <PreviewPage /> : null}
        {page === 'timeline' ? <TimelinePage /> : null}
        {page === 'rules' ? <RulesPage /> : null}
        {page === 'stats' ? <StatsPage /> : null}
        {page === 'settings' ? <SettingsPage /> : null}
      </main>
    </div>
  )
}
