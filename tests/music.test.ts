import assert from 'node:assert/strict'
import { test } from 'node:test'
import { demoSongs } from '../shared/demo.ts'
import { communitySong, communitySource, sessionCookie } from '../server/community.ts'
import { DemoPlayer, playableTracks, ServiceError } from '../server/player.ts'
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
  const written = { volume: 41, reducedMotion: true, opaque: true }
  assert.deepEqual(readPreferences({ getItem: key => key === preferencesKey ? JSON.stringify(written) : null }), written)
  assert.deepEqual(readPreferences({ getItem: () => '{"volume":900,"opaque":"true"}' }), defaultPreferences)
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
