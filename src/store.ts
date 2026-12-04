import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { emptyPlayback, type Mode, type Playback, type PlayerAction, type Playlist, type PlaylistDetail, type Session, type Song, type TrackList } from '../shared/music'
import { PageCache } from './page-cache'
import { defaultPreferences, preferencesKey, readPreferences } from './preferences'

export class ApiError extends Error {
  code: string
  constructor(message: string, code: string) {
    super(message)
    this.code = code
  }
}

export async function api<T>(endpoint: string, mode: Mode, body?: unknown): Promise<T> {
  const url = new URL(`/api/${endpoint}`, window.location.origin)
  url.searchParams.set('mode', mode)
  try {
    const response = await fetch(url, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const data = await response.json()
    if (!response.ok) throw new ApiError(data.message ?? '请求失败，请重试', data.code ?? 'LOCAL')
    return data
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('无法连接本机服务，请确认应用仍在运行', 'NETWORK')
  }
}

type Control = Extract<PlayerAction, { type: 'seek' }>

function readMode(): Mode {
  try { return sessionStorage.getItem('cloudMusicSimple.mode') === 'live' ? 'live' : 'demo' }
  catch { return 'demo' }
}

export const useMusic = defineStore('music', () => {
  const preferences = ref(readPreferences({ getItem: key => localStorage.getItem(key) }))
  const mode = ref<Mode>(readMode())
  const session = ref<Session>({ status: 'signed-out' })
  const playback = shallowRef<Playback>(emptyPlayback())
  const pendingSong = shallowRef<Song | null>(null)
  const playlists = ref<Playlist[]>([])
  const playerError = ref('')
  const accountError = ref('')
  const libraryError = ref('')
  const likedIds = ref<string[]>([])
  const likeError = ref('')
  const likesRevision = ref(0)
  const pendingLikes = new Set<string>()
  const playerBusy = ref(false)
  const accountBusy = ref(false)
  const authenticated = computed(() => mode.value === 'demo' || session.value.status === 'ready')
  const needsAuthorization = computed(() => mode.value === 'live' && !authenticated.value)
  const currentSongId = computed(() => playback.value.song?.id)
  const playingSongId = computed(() => playback.value.playing ? currentSongId.value : undefined)
  const liked = computed(() => new Set(likedIds.value))
  let revision = 0
  let sessionRevision = 0
  let playbackRequest = false
  let sessionRequest = false
  const queuedControls = new Map<Control['type'], { action: Control; version: number }>()
  const sendingControls = new Set<Control['type']>()
  const pages = new PageCache<TrackList | PlaylistDetail>()

  function setPreference<K extends keyof typeof defaultPreferences>(key: K, value: typeof defaultPreferences[K]) {
    preferences.value[key] = value
    try { localStorage.setItem(preferencesKey, JSON.stringify(preferences.value)) }
    catch { /* The running session keeps its settings when browser storage is unavailable. */ }
  }

  function clearLikes() {
    likedIds.value = []
    likeError.value = ''
    pendingLikes.clear()
  }

  function expire() {
    revision++
    pages.clear()
    clearLikes()
    session.value = { status: 'expired' }
    playlists.value = []
    libraryError.value = ''
    playback.value = emptyPlayback()
  }

  function readPage(endpoint: string) {
    if (!authenticated.value) return
    return pages.read(endpoint)
  }

  function loadPage(endpoint: string, force: boolean) {
    const source = mode.value
    return pages.load(endpoint, () => api<TrackList | PlaylistDetail>(endpoint, source), force)
  }

  async function loadPlaylists() {
    if (!authenticated.value) return
    const version = revision
    libraryError.value = ''
    try {
      const items = await api<Playlist[]>('playlists', mode.value)
      if (version === revision) playlists.value = items
    } catch (error) {
      if (version !== revision) return
      if (error instanceof ApiError && error.code === 'AUTH' && mode.value === 'live') expire()
      else libraryError.value = error instanceof Error ? error.message : '未能加载收藏歌单'
    }
  }

  async function loadLikes() {
    if (mode.value !== 'live' || !authenticated.value) return
    const version = revision
    try {
      const result = await api<{ ids: string[] }>('likes', 'live')
      if (version === revision) likedIds.value = result.ids
    } catch (error) {
      if (version !== revision) return
      if (error instanceof ApiError && error.code === 'AUTH') expire()
      else likeError.value = error instanceof Error ? error.message : '无法读取喜欢列表'
    }
  }

  async function setLiked(id: string, next: boolean) {
    if (mode.value !== 'live' || !authenticated.value || pendingLikes.has(id)) return
    pendingLikes.add(id)
    const version = revision
    const previous = likedIds.value
    const updated = new Set(previous)
    if (next) updated.add(id)
    else updated.delete(id)
    likedIds.value = [...updated]
    likeError.value = ''
    try {
      await api<{ id: string; liked: boolean }>('likes', 'live', { id, liked: next })
      if (version !== revision) return
      pages.delete('favorites')
      likesRevision.value++
    } catch (error) {
      if (version !== revision) return
      likedIds.value = previous
      if (error instanceof ApiError && error.code === 'AUTH') expire()
      else likeError.value = error instanceof Error ? error.message : '喜欢操作失败'
    } finally {
      pendingLikes.delete(id)
    }
  }

  async function refreshSession() {
    if (mode.value !== 'live' || sessionRequest || accountBusy.value) return
    sessionRequest = true
    const version = revision
    const request = sessionRevision
    try {
      const result = await api<Session>('session', 'live')
      if (version !== revision || request !== sessionRevision) return
      const wasReady = session.value.status === 'ready'
      if (wasReady && result.status !== 'ready') expire()
      else session.value = result
      accountError.value = ''
      if (!wasReady && result.status === 'ready') await Promise.all([loadPlaylists(), loadLikes()])
    } catch (error) {
      if (version === revision && request === sessionRevision) accountError.value = error instanceof Error ? error.message : '无法检查登录状态'
    } finally { sessionRequest = false }
  }

  async function connect() {
    if (accountBusy.value) return
    accountBusy.value = true
    sessionRevision++
    accountError.value = ''
    const version = revision
    try {
      const result = await api<Session>('session/login', 'live', {})
      if (version !== revision) return
      session.value = result
      if (result.status === 'ready') await Promise.all([loadPlaylists(), loadLikes()])
    } catch (error) {
      if (version === revision) {
        session.value = { status: 'signed-out' }
        accountError.value = error instanceof Error ? error.message : '无法开始扫码授权'
      }
    } finally { accountBusy.value = false }
  }

  async function readPlayback() {
    if (!authenticated.value || playerBusy.value || playbackRequest || sendingControls.has('seek')) return
    const version = revision
    const playbackVersion = playback.value
    playbackRequest = true
    try {
      const now = await api<Playback>('playback', mode.value)
      if (version === revision && playbackVersion === playback.value && !playerBusy.value && !sendingControls.has('seek')) {
        if (now.error && now.error !== playbackVersion.error) playerError.value = now.error
        playback.value = now
      }
    } catch (error) {
      if (version !== revision) return
      if (error instanceof ApiError && error.code === 'AUTH' && mode.value === 'live') expire()
      else playerError.value = error instanceof Error ? error.message : '无法读取播放状态'
    } finally { playbackRequest = false }
  }

  async function sendControl(action: Control) {
    const type = action.type
    queuedControls.set(type, { action, version: revision })
    if (sendingControls.has(type)) return
    sendingControls.add(type)
    try {
      for (let next = queuedControls.get(type); next; next = queuedControls.get(type)) {
        queuedControls.delete(type)
        if (next.version !== revision) continue
        try {
          await api<{ ok: true }>('playback/control', mode.value, next.action)
        } catch (error) {
          if (next.version !== revision || queuedControls.has(type)) continue
          if (error instanceof ApiError && error.code === 'AUTH' && mode.value === 'live') expire()
          else playerError.value = error instanceof Error ? error.message : '播放控制失败'
        }
      }
    } finally {
      sendingControls.delete(type)
    }
  }

  function seekTo(position: number) {
    if (!playback.value.song || playerBusy.value) return
    playerError.value = ''
    playback.value = { ...playback.value, position, sampledAt: Date.now() }
    void sendControl({ type: 'seek', position })
  }

  function previewSong(action: PlayerAction) {
    const { queue, index, mode: playMode } = playback.value
    if (playMode !== 'loop' || !queue.length || index < 0) return undefined
    const offset = action.type === 'next' ? 1 : action.type === 'previous' ? -1 : 0
    return offset ? queue[(index + offset + queue.length) % queue.length] : undefined
  }

  async function act(action: Exclude<PlayerAction, Control>, song?: Song) {
    if (playerBusy.value) return false
    playerBusy.value = true
    playerError.value = ''
    pendingSong.value = song ?? previewSong(action) ?? null
    if (pendingSong.value) queuedControls.delete('seek')
    const version = revision
    try {
      const state = await api<Playback>('playback', mode.value, action)
      if (version !== revision) return false
      playback.value = state
      if (state.error) playerError.value = state.error
      return true
    } catch (error) {
      if (version !== revision) return false
      if (error instanceof ApiError && error.code === 'AUTH' && mode.value === 'live') expire()
      else playerError.value = error instanceof Error ? error.message : '播放操作失败'
      return false
    } finally {
      pendingSong.value = null
      playerBusy.value = false
    }
  }

  async function disconnect() {
    if (accountBusy.value) return
    if (playback.value.playing) await act({ type: 'pause' })
    accountBusy.value = true
    sessionRevision++
    accountError.value = ''
    const version = revision
    try {
      const result = await api<Session>('session/logout', 'live', {})
      if (version !== revision) return
      expire()
      session.value = result
    } catch (error) {
      if (version === revision) accountError.value = error instanceof Error ? error.message : '退出失败'
    } finally { accountBusy.value = false }
  }

  async function setMode(value: Mode) {
    if (value === mode.value) return
    if (playback.value.playing) await act({ type: 'pause' })
    revision++
    pages.clear()
    clearLikes()
    mode.value = value
    session.value = { status: 'signed-out' }
    playlists.value = []
    libraryError.value = ''
    playerError.value = ''
    accountError.value = ''
    playback.value = emptyPlayback()
    try { sessionStorage.setItem('cloudMusicSimple.mode', value) } catch { /* Optional session storage. */ }
    if (value === 'live') await refreshSession()
    else await loadPlaylists()
    await readPlayback()
  }

  return {
    preferences, mode, session, playback, pendingSong, currentSongId, playingSongId, playlists, playerError, accountError, libraryError,
    likedIds, liked, likeError, likesRevision, playerBusy, accountBusy, authenticated, needsAuthorization, expire, setPreference, setMode,
    readPage, loadPage, loadPlaylists, loadLikes, setLiked, refreshSession, connect, disconnect, readPlayback, act, seekTo,
  }
})
