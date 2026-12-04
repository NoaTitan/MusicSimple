import type { IncomingMessage, ServerResponse } from 'node:http'
import { demoPlaylistSongs, demoPlaylists, demoSongs } from '../shared/demo.ts'
import type { Mode, PlayerAction, PlayMode, TrackList } from '../shared/music.ts'
import { CommunityMusic } from './community.ts'
import { DemoPlayer, ServiceError } from './player.ts'
import { settingsFile } from './settings-file.ts'

export const playerHost = '127.0.0.1'
export const playerPort = 5173
const hostHeader = `${playerHost}:${playerPort}`
export const playerOrigin = `http://${hostHeader}`
const community = new CommunityMusic()
const demo = new DemoPlayer()
const demoCatalog = new Map(demoSongs.map(song => [song.id, song]))
let liveOperation: Promise<unknown> = Promise.resolve()
const settingsReady = settingsFile.load().then(settings => {
  demo.setPlayMode(settings.playMode)
  community.setPlayMode(settings.playMode)
}).catch(() => undefined)
function persistMode(mode: PlayMode) {
  void settingsFile.save({ playMode: mode }).catch(() => undefined)
}
export function closeAudio() { community.close() }

function send(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(JSON.stringify(value))
}

async function readBody(req: IncomingMessage, tooLarge: string, limit = 65536): Promise<string> {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > limit) throw new ServiceError(413, 'INVALID_INPUT', tooLarge)
  }
  return body
}

async function readLike(req: IncomingMessage): Promise<{ id: string; liked: boolean }> {
  let value: unknown
  try { value = JSON.parse(await readBody(req, '请求内容太大')) }
  catch (error) {
    if (error instanceof ServiceError) throw error
    throw new ServiceError(400, 'INVALID_INPUT', '喜欢请求无效')
  }
  const like = value && typeof value === 'object' ? value as { id?: unknown; liked?: unknown } : {}
  if (typeof like.id === 'string' && /^[\w-]{1,128}$/.test(like.id) && typeof like.liked === 'boolean') {
    return { id: like.id, liked: like.liked }
  }
  throw new ServiceError(400, 'INVALID_INPUT', '喜欢请求无效')
}

const maxIds = 5000
const isId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value)

export async function readAction(req: IncomingMessage): Promise<PlayerAction> {
  let action
  try { action = JSON.parse(await readBody(req, '队列太大，请分批添加', 1048576)) }
  catch (error) {
    if (error instanceof ServiceError) throw error
    throw new ServiceError(400, 'INVALID_INPUT', '播放请求无效')
  }
  switch (action?.type) {
    case 'play':
    case 'play-all':
    case 'enqueue':
      if (!Array.isArray(action.ids) || !action.ids.length || !action.ids.every(isId)) break
      if (action.ids.length > maxIds) throw new ServiceError(413, 'INVALID_INPUT', `列表太大，一次最多播放 ${maxIds} 首`)
      if (action.start !== undefined && (action.type === 'enqueue' || !isId(action.start))) break
      return action
    case 'seek':
      if (Number.isFinite(action.position) && action.position >= 0 && action.position <= 86400) return action
      break
    case 'mode':
      if (action.mode === 'loop' || action.mode === 'shuffle') return action
      break
    case 'pause':
    case 'resume':
    case 'next':
    case 'previous':
      return action
  }
  throw new ServiceError(400, 'INVALID_INPUT', '播放请求无效')
}

const trackList = (songs: TrackList['songs']): TrackList => ({ songs, total: songs.length, incomplete: false })

async function route(req: IncomingMessage): Promise<unknown> {
  if (req.headers.host !== hostHeader ||
      (req.headers.origin && req.headers.origin !== playerOrigin) ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    throw new ServiceError(403, 'ORIGIN', '请通过本机播放器地址访问')
  }
  if (req.method === 'POST' && (!req.headers['content-type']?.startsWith('application/json') || req.headers.origin !== playerOrigin)) {
    throw new ServiceError(403, 'ORIGIN', '请求来源无效')
  }
  const url = new URL(req.url ?? '/', playerOrigin)
  const mode: Mode = url.searchParams.get('mode') === 'live' ? 'live' : 'demo'
  const live = mode === 'live'
  const key = `${req.method} ${url.pathname}`
  switch (key) {
    case 'GET /api/health':
      return { app: 'cloud-music-simple' }
    case 'GET /api/session':
      return live ? community.session() : { status: 'signed-out' }
    case 'POST /api/session/login':
      return community.login()
    case 'POST /api/session/logout':
      return community.logout()
    case 'GET /api/playback':
      return live ? community.playback() : demo.read()
    case 'POST /api/playback':
    case 'POST /api/playback/control': {
      const action = await readAction(req)
      const snapshot = key === 'POST /api/playback'
      if (!snapshot && action.type !== 'seek') {
        throw new ServiceError(400, 'INVALID_INPUT', '此接口仅用于进度控制')
      }
      if (!live) {
        const playback = demo.act(action, demoCatalog)
        if (action.type === 'mode') persistMode(action.mode)
        return snapshot ? playback : { ok: true }
      }
      const work = liveOperation.then(() => community.act(action, snapshot))
      liveOperation = work.catch(() => undefined)
      const result = await work
      if (action.type === 'mode') persistMode(action.mode)
      return result
    }
    case 'GET /api/likes':
      return live ? { ids: await community.likedIds() } : { ids: [] }
    case 'POST /api/likes': {
      if (!live) throw new ServiceError(400, 'INVALID_INPUT', '演示模式不支持喜欢歌曲')
      const like = await readLike(req)
      return community.setLiked(like.id, like.liked)
    }
    case 'GET /api/daily':
      return live ? community.daily() : trackList(demoSongs.slice(0, 8))
    case 'GET /api/favorites':
      return live ? community.favorite() : trackList(demoSongs.filter((_, i) => [0, 1, 3, 5, 7, 8, 10].includes(i)))
    case 'GET /api/playlists':
      return live ? community.collected() : demoPlaylists
    case 'GET /api/search': {
      const query = (url.searchParams.get('q') ?? '').trim().slice(0, 100)
      if (!query) return trackList([])
      return live ? community.search(query) : trackList(demoSongs.filter(song =>
        [song.title, song.artist, song.album].some(value => value.toLowerCase().includes(query.toLowerCase()))))
    }
  }
  const match = /^\/api\/playlists\/([\w-]{1,128})$/.exec(url.pathname)
  if (req.method === 'GET' && match) {
    if (live) return community.playlist(match[1])
    const playlist = demoPlaylists.find(item => item.id === match[1])
    if (playlist) return { playlist, ...trackList(demoPlaylistSongs[playlist.id]) }
  }
  throw new ServiceError(404, 'NOT_FOUND', '找不到这个页面或歌单')
}

export async function serveApi(req: IncomingMessage, res: ServerResponse) {
  try {
    await settingsReady
    send(res, 200, await route(req))
  } catch (error) {
    if (error instanceof ServiceError) send(res, error.status, { code: error.code, message: error.message })
    else send(res, 500, { code: 'LOCAL', message: '本机播放器请求失败，请稍后重试' })
  }
}
