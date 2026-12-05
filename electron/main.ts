import { readFile, stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { closeAudio, playerHost, playerOrigin, serveApi, setPlayerPort } from '../server/index.ts'

const contentTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

const root = join(app.getAppPath(), 'dist')
const preload = join(app.getAppPath(), 'dist-electron', 'preload.cjs')
const minWidth = 1024
const minHeight = 720
let server: Server | undefined
let window: BrowserWindow | undefined

/** Serve the built interface from the same origin as the API, so every origin check still holds. */
async function serveFile(req: IncomingMessage, res: ServerResponse) {
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)).replace(/^[\\/]+/, '')
  const file = join(root, path || 'index.html')
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end()
    return
  }
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file')
    res.writeHead(200, {
      'Content-Type': contentTypes[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    res.end(await readFile(file))
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found')
  }
}

function startServer() {
  const created = createServer((req, res) => {
    if (/^\/api(?:\/|\?|$)/.test(req.url ?? '')) {
      void serveApi(req, res)
      return
    }
    void serveFile(req, res)
  })
  return new Promise<void>((resolve, reject) => {
    created.once('error', reject)
    created.listen(0, playerHost, () => {
      const address = created.address()
      setPlayerPort(typeof address === 'object' && address ? address.port : 0)
      server = created
      resolve()
    })
  })
}

function isMainWindowEvent(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  return Boolean(window && event.senderFrame === event.sender.mainFrame && BrowserWindow.fromWebContents(event.sender) === window)
}

function sendWindowState() {
  if (!window || window.webContents.isDestroyed()) return
  window.webContents.send('window:state-changed', { maximized: window.isMaximized() })
}

function registerWindowControls() {
  ipcMain.on('window:minimize', event => {
    if (isMainWindowEvent(event)) window?.minimize()
  })
  ipcMain.on('window:toggle-maximize', event => {
    if (!isMainWindowEvent(event) || !window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  ipcMain.on('window:close', event => {
    if (isMainWindowEvent(event)) window?.close()
  })
  ipcMain.handle('window:get-state', event => {
    if (!isMainWindowEvent(event)) return { maximized: false }
    return { maximized: window?.isMaximized() ?? false }
  })
}

function createWindow() {
  const created = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth,
    minHeight,
    title: 'CloudMusic Simple',
    backgroundColor: '#f4f4f6',
    titleBarStyle: 'hidden',
    titleBarOverlay: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload },
  })
  window = created
  created.removeMenu()
  created.on('ready-to-show', sendWindowState)
  created.on('maximize', sendWindowState)
  created.on('unmaximize', sendWindowState)
  created.on('restore', sendWindowState)
  created.on('page-title-updated', event => event.preventDefault())
  created.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  void created.loadURL(playerOrigin + '/')
  created.on('closed', () => { if (window === created) window = undefined })
}

function shutdown() {
  closeAudio()
  server?.close()
  server = undefined
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.whenReady().then(async () => {
    app.setAppUserModelId('com.cloudmusic.simple')
    registerWindowControls()
    await startServer()
    createWindow()
  }).catch(error => {
    console.error('启动失败', error)
    app.quit()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', shutdown)
  app.on('will-quit', shutdown)
}
