# TidyDesk

A quiet, local-first organizer for Windows **Downloads** and **Desktop** folders.
Preview every move before it happens, sort by sensible categories, and undo any
move — individually, by selection, or as a whole session.

No account. No cloud. No telemetry. Just your files, on your PC.

---

## Highlights

- **Dry-run preview first.** A full table of file, type, size, source, destination,
  matched rule and status. Nothing is moved while you are previewing or changing rules.
- **Undo everything.** Every move is written to an atomic local journal. Restore one
  file, a selection, or an entire session from the Timeline.
- **Never overwrites, never deletes.** Name collisions become `name (2).ext`.
  Undo also picks a numbered name instead of replacing an existing file.
- **Watch mode per folder.** New files are picked up after they settle. Choose
  *notify me* or *auto-organize*, and pause any folder at any time.
- **Honest stats.** Today / week / all-time counts, space organized, top categories,
  biggest session, stale partials and a clutter score per folder.
- **Conservative by default.** Folders are never moved. Hidden and system files are
  skipped. Locked files are reported, not forced. Stale partial downloads are only
  quarantined if you explicitly enable that rule.
- **Local data only.** Settings and the journal are plain JSON files in
  `%APPDATA%\tidydesk` (override with `TIDY_DESK_DATA`).

## Safety model

| Situation | What TidyDesk does |
| --- | --- |
| Destination file already exists | Moves to `name (2).ext`, then `name (3).ext`, … |
| Source file is locked / in use | Skips it and reports the reason |
| File is hidden or marked system | Skips it (configurable, on by default) |
| Folder / directory | Never moves or renames it |
| Partial download is recent | Leaves it alone as a *recent partial* |
| Partial download is stale | Optional quarantine into `_Quarantine`; never deleted |
| Large batch | Asks for confirmation above the threshold (default 50 files) |
| App crashes during a run | Live `.jsonl` session log is replayed into the journal on next start |
| Undo target name is taken | Restores as a numbered copy; never overwrites |
| Journal write | Atomic replace with `.bak` fallback |

Directories named inside a managed folder (including the `_Sorted` destination)
are left untouched, and TidyDesk never scans inside them by default.

## Default categories

Images, Documents, Spreadsheets, Presentations, Archives, Installers, Audio,
Video, Code, Data, Ebooks, Fonts — plus **Other**, **Shortcuts**, **Temp/Partials**
and **Build Artifacts** which are shipped disabled.

Every rule is editable: name, description, icon, colour, destination folder,
extension list and enabled state. Rules are evaluated **top to bottom; first enabled
match wins**. Reorder rules with the arrows on the Rules page.

## Getting started

Requirements: Windows 10/11, Node.js 20+ and npm.

```bash
npm install
npm run dev
```

`npm run dev` opens the app with hot reload. On first start TidyDesk detects
`%USERPROFILE%\Downloads` and your Desktop (including OneDrive-redirected Desktop)
and adds them as managed folders.

### Everyday flow

1. Open **Overview** and review the clutter score and folder cards.
2. Press **Review what will move** to build a dry-run plan.
3. Filter, search, select files, and read the destination + status for each row.
4. Press **Organize** and confirm. Progress is shown live.
5. Find everything in the source folder under `_Sorted\<Category>\`.
6. If anything looks wrong, open **Timeline** and undo the session.

### Watch mode

Enable the switch on a folder card or in Settings, then choose:

- **Notify** — TidyDesk shows a notification and a *Review* action.
- **Auto-organize** — a settled batch is organized automatically, with an Undo action.

Files must remain unchanged for the configured settle time (default 3 seconds)
before watch mode acts, so half-written downloads are not touched.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Electron app in development mode |
| `npm run typecheck` | Strict TypeScript check for main + renderer |
| `npm test` | Run the Vitest suite (rules, collisions, planning, undo, journal, stats) |
| `npm run build` | Typecheck and build `out/` |
| `npm run start` | Preview the production build |
| `npm run smoke` | Build and capture a screenshot in a temporary data dir |
| `npm run dist` | Build the Windows NSIS installer and portable executable |
| `npm run release` | Build and publish a GitHub release |

Packaging expects `build/icon.ico`. The committed icon can be regenerated with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/generate-icon.ps1
```

Smoke screenshots can cover several pages:

```powershell
$env:TIDY_SMOKE_PAGES="overview,preview,timeline,rules,stats,settings"
$env:TIDY_SMOKE_SCREENSHOT="$PWD\smoke.png"
npx electron . --smoke-test
```

## Architecture

```
src/
  shared/            Domain types, default rules, settings sanitising, IPC contract
  main/
    index.ts         Electron lifecycle, window creation, smoke-test hooks
    ipc.ts           Controllers for every renderer request + watcher wiring
    services/
      scanner.ts     Top-level (or recursive) scan, hidden/system detection
      planner.ts     Dry-run plan, rule matching, conflicts, quarantine
      executor.ts    Crash-safe moves, live journal log, progress events
      undo.ts        Collision-safe restoration
      journal.ts     Atomic JSON journal, .bak fallback, pending-session recovery
      stats.ts       Aggregations, timeline buckets, clutter + stale partials
      watcher.ts     Chokidar watchers, debounce/stability, notify vs auto
      settings.ts    Persisted settings
      folders.ts     Downloads/Desktop/OneDrive auto-detection
      pathUtils.ts   Path safety, free-name search, normalisation
  preload/           contextBridge API surface (no Node in the renderer)
  renderer/
    src/state.tsx    App context: data refresh, toasts, confirms, undo, progress
    src/pages/       Overview, Preview, Timeline, Rules, Stats, Settings
    src/styles.css   Hand-written design system, dark/light themes
tests/
  core.test.ts       Behavioural tests for the safety-critical services
```

- **Renderer** is React 19 + TypeScript, bundled by `electron-vite`.
- **Main process** owns all filesystem access; the renderer only sees typed IPC.
- **Journal** is JSON at `<data>\journal.json`. During a run, each move is appended
  to `<data>\journal-pending\<session>.jsonl` before and after the filesystem call,
  so an interrupted run can be reconstructed.
- **Themes** are CSS custom properties; `system` follows the Windows theme.

## Data & privacy

- Settings: `%APPDATA%\tidydesk\settings.json`
- Journal: `%APPDATA%\tidydesk\journal.json` (+ `.bak`)
- Live recovery logs: `%APPDATA%\tidydesk\journal-pending\`

The app makes no network requests. The only external process it launches is
PowerShell's `Get-ChildItem`, used once per scan to read Windows hidden/system
attributes that Node's `fs` does not expose.

## Limits

- Windows is the primary target; macOS/Linux may run but are not packaged.
- Files currently in use by another program are skipped, not retried automatically.
- Watch mode runs while TidyDesk is open.
- Undo restores the file; it does not recreate a session's original folder times.

## License

MIT © 2026 Tafsir Ahmed Faiyaz
