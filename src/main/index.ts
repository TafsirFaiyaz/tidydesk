import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { app, BrowserWindow, Menu, shell } from 'electron'
import { attachWindow, createController } from './ipc'

const isSmokeTest = process.argv.includes('--smoke-test')
let mainWindow: BrowserWindow | null = null
let shutdown: (() => Promise<void>) | null = null

if (isSmokeTest) {
  app.setPath('userData', path.join(os.tmpdir(), 'tidydesk-smoke-data'))
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1340,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    show: false,
    backgroundColor: '#0b0d12',
    title: 'TidyDesk',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => {
    win.show()
    win.focus()
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  if (isSmokeTest) {
    win.webContents.on('console-message', (_event, level, message) => {
      console.log(`[renderer:${level}] ${message}`)
    })
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void (async () => {
          const pages = (process.env['TIDY_SMOKE_PAGES'] ?? 'overview')
            .split(',')
            .map((page) => page.trim())
            .filter(Boolean)
          const base = process.env.TIDY_SMOKE_SCREENSHOT || path.join(os.tmpdir(), 'tidydesk-smoke.png')
          try {
            for (const page of pages) {
              const label = page.charAt(0).toUpperCase() + page.slice(1)
              const clicked = await win.webContents.executeJavaScript(
                `(() => { const item = [...document.querySelectorAll('.nav-item')].find((node) => node.textContent.trim().startsWith(${JSON.stringify(label)})); if (item) item.click(); return Boolean(item) })()`
              )
              if (!clicked) console.warn(`Smoke: no nav item found for ${page}`)
              await new Promise((resolve) => setTimeout(resolve, 2200))
              const image = await win.webContents.capturePage()
              const out =
                pages.length === 1
                  ? base
                  : path.join(path.dirname(base), `${path.basename(base, path.extname(base))}-${page}.png`)
              await fs.writeFile(out, image.toPNG())
              console.log(`SMOKE_SCREENSHOT=${out}`)
            }
          } catch (error) {
            console.error('Smoke capture failed', error)
          } finally {
            app.exit(0)
          }
        })()
      }, 2600)
    })
  }

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  return win
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.tafsirfaiyaz.tidydesk')
    Menu.setApplicationMenu(null)

    try {
      const controller = await createController()
      shutdown = controller.shutdown
    } catch (error) {
      console.error('Failed to start TidyDesk', error)
    }

    mainWindow = createWindow()
    attachWindow(mainWindow)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow()
        attachWindow(mainWindow)
      }
    })
  })

  app.on('before-quit', () => {
    if (shutdown) void shutdown()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
