import { createServer, preview } from 'vite'
import { playerOrigin, playerPort } from './index.ts'

let server

try {
  if (process.argv.includes('--preview')) {
    server = await preview()
  } else {
    server = await createServer()
    await server.listen()
  }
  server.printUrls()
  process.once('SIGINT', () => void server.close())
  process.once('SIGTERM', () => void server.close())
} catch (error) {
  await server?.close()
  const portInUse = error?.code === 'EADDRINUSE' || error?.message?.includes(`Port ${playerPort} is already in use`)
  if (portInUse) {
    const running = await fetch(`${playerOrigin}/api/health`, { signal: AbortSignal.timeout(1200) })
      .then(response => response.ok ? response.json() : null)
      .catch(() => null)
    if (running?.app === 'cloud-music-simple') {
      console.log(`CloudMusicSimple 已在运行。打开 ${playerOrigin}/ 即可使用。`)
    } else {
      console.error(`网页端口 ${playerPort} 已被其他程序占用。请关闭占用端口的程序后重试。`)
      process.exitCode = 1
    }
  } else {
    console.error(`启动失败。\n${error?.message ?? error}`)
    process.exitCode = 1
  }
}
