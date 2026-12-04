import assert from 'node:assert/strict'
import type { IncomingMessage } from 'node:http'
import { test } from 'node:test'
import { demoSongs } from '../shared/demo.ts'
import { communitySong, communitySource, likeParams, sessionCookie } from '../server/community.ts'
import { readAction } from '../server/index.ts'
import type { MpvEvent } from '../server/mpv.ts'
import { NetworkPlayer } from '../server/network-player.ts'
import { DemoPlayer, playableTracks, ServiceError } from '../server/player.ts'
import { parseSettings } from '../server/settings-file.ts'
import { defaultPreferences, preferencesKey, readPreferences } from '../src/preferences.ts'

test('demo playback keeps its queue through pause, seek and natural advance', context => {
  const clock = context.mock.method(Date, 'now', () => 10000)
  const catalog = new Map(demoSongs.map(song => [song.id, song]))
  const player = new DemoPlayer()
  const ids = demoSongs.slice(0, 2).map(song => song.id)
  assert.equal(player.act({ type: 'play-all', ids }, catalog).song?.id, ids[0])
  player.act({ type: 'seek', position: 31 }, catalog)
  clock.mock.mockImplementation(() => 12000)
  assert.equal(player.read().song?.id, ids[1])
  assert.equal(player.read().position, 1)
  player.act({ type: 'pause' }, catalog)
  clock.mock.mockImplementation(() => 35000)
  assert.equal(player.read().position, 1)
  assert.deepEqual(player.read().queue.map(song => song.id), ids)
  player.act({ type: 'previous' }, catalog)
  assert.equal(player.read().position, 0)
  assert.equal(player.read().song?.id, ids[0])
})

test('unplayable entries are filtered without losing valid queue ordering', () => {
  const [song, other] = demoSongs
  const catalog = new Map([[song.id, song], [other.id, { ...other, availability: 'unavailable' as const }]])
  assert.deepEqual(playableTracks([other.id, song.id], catalog), [song])
  assert.throws(() => playableTracks([other.id], catalog), (error: unknown) => error instanceof ServiceError && error.code === 'NO_AUDIO')
})

test('community results normalize playlist track metadata and upstream restrictions', () => {
  const entry = {
    id: 141, name: '曲目', dt: 155000,
    artists: [{ name: '歌手' }], album: { name: '专辑', picUrl: 'http://p2.music.126.net/image.jpg' },
  }
  const song = communitySong(entry)
  assert.ok(song)
  assert.equal(song.duration, 155)
  assert.equal(song.availability, 'unknown')
  assert.equal(song.artwork?.url, 'https://p2.music.126.net/image.jpg')
  assert.equal(communitySong(entry, { st: -200 })?.availability, 'unavailable')
  assert.equal(communitySong({ ...entry, id: '../../bad' }), undefined)
})

test('saved preferences survive reload, with safe defaults for corrupt or unavailable storage', () => {
  const written = { reducedMotion: true, opaque: true }
  assert.deepEqual(readPreferences({ getItem: key => key === preferencesKey ? JSON.stringify(written) : null }), written)
  assert.deepEqual(readPreferences({ getItem: () => '{"volume":900,"opaque":"true"}' }), defaultPreferences)
  assert.deepEqual(readPreferences({ getItem: () => '{"opaque":true,"reducedMotion":true}' }), { reducedMotion: true, opaque: true })
  assert.deepEqual(readPreferences({ getItem: () => 'bad json' }), defaultPreferences)
  assert.deepEqual(readPreferences({ getItem: () => { throw new Error('storage disabled') } }), defaultPreferences)
})

test('QR response keeps the session cookies and drops all Set-Cookie attributes', () => {
  assert.equal(sessionCookie({ cookie: ['MUSIC_U=fixture; Path=/; HttpOnly', '__csrf=check; Domain=.music.163.com'] }),
    'MUSIC_U=fixture; __csrf=check')
  assert.equal(sessionCookie({ body: { cookie: '__csrf=only' } }), '')
})

test('audio accepts authorized NetEase CDN responses and retains trial boundaries', () => {
  const url = 'http://m701.music.126.net/fixture.mp3'
  assert.deepEqual(communitySource({ code: 200, url, freeTrialInfo: { start: 35, end: 65 } }), {
    url: 'https://m701.music.126.net/fixture.mp3', trial: { start: 35, end: 65 },
  })
  assert.equal(communitySource({ code: 403, url }), undefined)
  assert.equal(communitySource({ code: 200, url: 'https://example.com/demo.mp3' }), undefined)
  assert.equal(communitySource({ code: 200, url, freeTrialInfo: { start: 35 } }), undefined)
})

test('an mpv event that lands during a playback sample is never overwritten by that sample', async () => {
  const song = demoSongs[0]
  const catalog = new Map([[song.id, song]])
  const properties: Record<string, unknown> = { 'time-pos': 12, duration: 32, pause: false, 'paused-for-cache': false }
  let emit: (event: MpvEvent) => void = () => {}
  let release: () => void = () => {}
  const sampled = new Promise<void>(resolve => { release = resolve })
  const mpv = {
    started: true,
    async send(command: (string | number | boolean)[]) {
      if (command[0] !== 'get_property') return undefined
      await sampled
      return properties[String(command[1])]
    },
    close() {},
  }
  const player = new NetworkPlayer(
    async () => ({ url: 'https://m701.music.126.net/fixture.mp3' }),
    event => { emit = event; return mpv },
  )

  await player.act({ type: 'play-all', ids: [song.id] }, catalog, true)
  emit({ event: 'file-loaded' })
  const sample = player.read()
  emit({ event: 'end-file', reason: 'error' })
  release()
  const state = await sample

  assert.equal(state.song?.id, song.id)
  assert.equal(state.playing, false)
  assert.equal(state.error, '网易云音源未能播放，请重试或切歌。')
})

test('like requests send the string flag the community module expects', () => {
  assert.deepEqual(likeParams('347230', '42', true), { id: '347230', uid: '42', like: 'true' })
  assert.deepEqual(likeParams('347230', '42', false), { id: '347230', uid: '42', like: 'false' })
})

test('saved settings fall back to list loop for missing, invalid or corrupt content', () => {
  assert.deepEqual(parseSettings('{"playMode":"shuffle"}'), { playMode: 'shuffle' })
  assert.deepEqual(parseSettings('{"playMode":"loop"}'), { playMode: 'loop' })
  assert.deepEqual(parseSettings('{"playMode":"order"}'), { playMode: 'loop' })
  assert.deepEqual(parseSettings('{}'), { playMode: 'loop' })
  assert.deepEqual(parseSettings('bad json'), { playMode: 'loop' })
})

test('list loop wraps to the first track when the queue ends', context => {
  const clock = context.mock.method(Date, 'now', () => 10000)
  const catalog = new Map(demoSongs.map(song => [song.id, song]))
  const ids = demoSongs.slice(0, 2).map(song => song.id)
  const player = new DemoPlayer()
  player.act({ type: 'play-all', ids }, catalog)
  assert.equal(player.act({ type: 'next' }, catalog).song?.id, ids[1])
  player.act({ type: 'seek', position: 31 }, catalog)
  clock.mock.mockImplementation(() => 12000)
  const state = player.read()
  assert.equal(state.song?.id, ids[0])
  assert.equal(state.position, 1)
  assert.equal(state.playing, true)
  assert.equal(player.act({ type: 'previous' }, catalog).song?.id, ids[1])
})

test('shuffle plays every queued track once before reshuffling and rewinds to the previous track', context => {
  context.mock.method(Date, 'now', () => 10000)
  context.mock.method(Math, 'random', () => 0.5)
  const catalog = new Map(demoSongs.map(song => [song.id, song]))
  const ids = demoSongs.slice(0, 4).map(song => song.id)
  const player = new DemoPlayer()
  player.act({ type: 'play-all', ids }, catalog)
  const state = player.act({ type: 'mode', mode: 'shuffle' }, catalog)
  assert.equal(state.mode, 'shuffle')
  assert.equal(state.song?.id, ids[0])

  const visited = [state.song?.id]
  for (let step = 1; step < ids.length; step++) visited.push(player.act({ type: 'next' }, catalog).song?.id)
  assert.deepEqual([...visited].sort(), [...ids].sort())
  assert.equal(player.act({ type: 'previous' }, catalog).song?.id, visited[visited.length - 2])

  player.act({ type: 'next' }, catalog)
  const current = player.read().song?.id
  assert.notEqual(player.act({ type: 'next' }, catalog).song?.id, current)
})

test('network playback follows the play mode on natural end and a mode change keeps the current track', async () => {
  const songs = demoSongs.slice(0, 3)
  const catalog = new Map(songs.map(song => [song.id, song]))
  const properties: Record<string, unknown> = { 'time-pos': 5, duration: 32, pause: false, 'paused-for-cache': false }
  let emit: (event: MpvEvent) => void = () => {}
  const mpv = {
    started: true,
    async send(command: (string | number | boolean)[]) {
      return command[0] === 'get_property' ? properties[String(command[1])] : undefined
    },
    close() {},
  }
  const player = new NetworkPlayer(
    async () => ({ url: 'https://m701.music.126.net/fixture.mp3' }),
    event => { emit = event; return mpv },
  )

  await player.act({ type: 'play-all', ids: songs.map(song => song.id) }, catalog, true)
  emit({ event: 'file-loaded' })
  emit({ event: 'end-file', reason: 'eof' })
  const looped = await player.act({ type: 'pause' }, catalog, true)
  assert.equal(looped.song?.id, songs[1].id)

  const switched = await player.act({ type: 'mode', mode: 'shuffle' }, catalog, true)
  assert.equal(switched.mode, 'shuffle')
  assert.equal(switched.song?.id, songs[1].id)

  emit({ event: 'end-file', reason: 'eof' })
  const shuffled = await player.act({ type: 'pause' }, catalog, true)
  assert.notEqual(shuffled.song?.id, songs[1].id)
  assert.ok(songs.some(song => song.id === shuffled.song?.id))
})

test('clicking a track queues the whole list and starts from that track', context => {
  context.mock.method(Date, 'now', () => 10000)
  const catalog = new Map(demoSongs.map(song => [song.id, song]))
  const ids = demoSongs.slice(0, 4).map(song => song.id)
  const player = new DemoPlayer()
  const state = player.act({ type: 'play', ids, start: ids[2] }, catalog)
  assert.deepEqual(state.queue.map(song => song.id), ids)
  assert.equal(state.index, 2)
  assert.equal(state.song?.id, ids[2])
  assert.equal(player.act({ type: 'next' }, catalog).song?.id, ids[3])
  assert.equal(player.act({ type: 'previous' }, catalog).song?.id, ids[2])
})

test('shuffle starts from the clicked track and still covers every queued track', context => {
  context.mock.method(Date, 'now', () => 10000)
  context.mock.method(Math, 'random', () => 0.5)
  const catalog = new Map(demoSongs.map(song => [song.id, song]))
  const ids = demoSongs.slice(0, 4).map(song => song.id)
  const player = new DemoPlayer('shuffle')
  const state = player.act({ type: 'play', ids, start: ids[2] }, catalog)
  assert.deepEqual(state.queue.map(song => song.id), ids)
  assert.equal(state.song?.id, ids[2])
  const visited = [state.song?.id]
  for (let step = 1; step < ids.length; step++) visited.push(player.act({ type: 'next' }, catalog).song?.id)
  assert.deepEqual([...visited].sort(), [...ids].sort())
})

test('network playback starts the queue at the clicked track', async () => {
  const songs = demoSongs.slice(0, 3)
  const catalog = new Map(songs.map(song => [song.id, song]))
  const mpv = {
    started: true,
    async send(command: (string | number | boolean)[]) {
      return command[0] === 'get_property' ? { 'time-pos': 5, duration: 32, pause: false, 'paused-for-cache': false }[String(command[1])] : undefined
    },
    close() {},
  }
  const player = new NetworkPlayer(async () => ({ url: 'https://m701.music.126.net/fixture.mp3' }), () => mpv)
  const state = await player.act({ type: 'play', ids: songs.map(song => song.id), start: songs[2].id }, catalog, true)
  assert.equal(state.song?.id, songs[2].id)
  assert.equal(state.index, 2)
  assert.deepEqual(state.queue.map(song => song.id), songs.map(song => song.id))
})

test('play requests accept a whole list with a start track and reject malformed ones', async () => {
  const request = (value: unknown) => ({
    async *[Symbol.asyncIterator]() { yield JSON.stringify(value) },
  }) as unknown as IncomingMessage
  const invalid = (error: unknown) => error instanceof ServiceError && error.code === 'INVALID_INPUT'
  assert.deepEqual(await readAction(request({ type: 'play', ids: ['1', '2', '3'], start: '2' })), { type: 'play', ids: ['1', '2', '3'], start: '2' })
  assert.deepEqual(await readAction(request({ type: 'play-all', ids: ['1'] })), { type: 'play-all', ids: ['1'] })
  await assert.rejects(readAction(request({ type: 'play', ids: ['1'], start: 7 })), invalid)
  await assert.rejects(readAction(request({ type: 'play', ids: [] })), invalid)
  await assert.rejects(readAction(request({ type: 'enqueue', ids: ['1'], start: '1' })), invalid)
  await assert.rejects(readAction(request({ type: 'play', ids: Array.from({ length: 5001 }, (_, index) => String(index + 1)) })),
    (error: unknown) => error instanceof ServiceError && error.status === 413)
})
