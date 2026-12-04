import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { closeAudio, playerHost, playerPort, serveApi } from './server/index.ts'

const listen = { host: playerHost, port: playerPort, strictPort: true }

function musicApi(req: IncomingMessage, res: ServerResponse, next: () => void) {
  if (!/^\/api(?:\/|\?|$)/.test(req.url ?? '')) {
    next()
    return
  }
  void serveApi(req, res)
}

export default defineConfig({
  plugins: [vue(), {
    name: 'cloud-music-api',
    configureServer(server) {
      server.middlewares.use(musicApi)
      server.httpServer?.once('close', closeAudio)
    },
    configurePreviewServer(server) {
      server.middlewares.use(musicApi)
      server.httpServer.once('close', closeAudio)
    },
  }],
  server: listen,
  preview: listen,
})
