import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PageCache, pageCacheTtlMs } from '../src/page-cache.ts'

test('a successful page stays fresh for ten minutes and can be refreshed early', async context => {
  let time = 1000
  context.mock.method(Date, 'now', () => time)
  const cache = new PageCache<number>()
  let requests = 0
  const fetchPage = async () => ++requests

  assert.equal(await cache.load('daily', fetchPage), 1)
  time += pageCacheTtlMs - 1
  assert.deepEqual(cache.read('daily'), { data: 1, fresh: true })
  assert.equal(await cache.load('daily', fetchPage), 1)
  time++
  assert.deepEqual(cache.read('daily'), { data: 1, fresh: false })
  assert.equal(await cache.load('daily', fetchPage), 2)
  assert.equal(await cache.load('daily', fetchPage, true), 3)
  assert.equal(await cache.load('favorites', fetchPage), 4)
  assert.equal(await cache.load('daily', fetchPage), 3)
})

test('concurrent navigation shares a request and a previous session cannot refill cleared pages', async () => {
  const cache = new PageCache<string>()
  let finish!: (value: string) => void
  const previous = new Promise<string>(resolve => { finish = resolve })
  const first = cache.load('playlists/a', () => previous)
  assert.equal(cache.load('playlists/a', async () => 'duplicate', true), first)
  cache.clear()
  assert.equal(await cache.load('playlists/a', async () => 'new account'), 'new account')
  finish('old account')
  await first
  assert.deepEqual(cache.read('playlists/a'), { data: 'new account', fresh: true })
})

test('deleting a page forces a new request and an in-flight request cannot refill it', async () => {
  const cache = new PageCache<string>()
  let finish!: (value: string) => void
  const pending = new Promise<string>(resolve => { finish = resolve })
  const stale = cache.load('favorites', () => pending)
  cache.delete('favorites')
  assert.equal(await cache.load('favorites', async () => 'fresh'), 'fresh')
  finish('stale')
  await stale
  assert.deepEqual(cache.read('favorites'), { data: 'fresh', fresh: true })
})

test('refresh failures preserve the last success and a first-time failure remains retryable', async () => {
  const cache = new PageCache<string[]>()
  const offline = async () => { throw new Error('offline') }
  await cache.load('search?q=empty', async () => [])
  await assert.rejects(cache.load('search?q=empty', offline, true), /offline/)
  assert.deepEqual(cache.read('search?q=empty')?.data, [])
  await assert.rejects(cache.load('search?q=retry', offline), /offline/)
  assert.equal(cache.read('search?q=retry'), undefined)
  assert.deepEqual(await cache.load('search?q=retry', async () => ['song']), ['song'])
})
