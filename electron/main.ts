import { readFile, stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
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
const minWidth = 1024
const minHeight = 768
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

function createWindow() {
  window = new BrowserWindow({
    width: 1200,
    height: 900,
    minWidth,
    minHeight,
    title: 'CloudMusic Simple',
    backgroundColor: '#f4f4f6',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  window.on('page-title-updated', event => event.preventDefault())
  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  void window.loadURL(playerOrigin + '/')
  window.on('closed', () => { window = undefined })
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
