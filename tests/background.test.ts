import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { maxBackgroundBytes } from '../shared/music.ts'
import { createBackgroundFile, detectImageType } from '../server/background-file.ts'
import { ServiceError } from '../server/player.ts'

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const jpeg = Buffer.from('ffd8ffe000104a4649460001', 'hex')
const gif = Buffer.from('474946383961000100000000', 'hex')
const webp = Buffer.from('524946461a00000057454250', 'hex')

async function withDirectory(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), 'cloud-music-background-'))
  try { await run(directory) } finally { await rm(directory, { recursive: true, force: true }) }
}

test('only real image headers are accepted as a background', () => {
  assert.equal(detectImageType(png), 'png')
  assert.equal(detectImageType(jpeg), 'jpeg')
  assert.equal(detectImageType(gif), 'gif')
  assert.equal(detectImageType(webp), 'webp')
  assert.equal(detectImageType(Buffer.from('not an image at all')), null)
  assert.equal(detectImageType(Buffer.from('8950', 'hex')), null)
})

test('a saved background survives a reload and replacing it leaves a single file', async () => {
  await withDirectory(async (directory) => {
    const file = createBackgroundFile(directory)
    assert.equal(await file.load(), null)
    await file.save(png)
    const loaded = await file.load()
    assert.equal(loaded?.type, 'png')
    assert.deepEqual(loaded?.data, png)
    await file.save(jpeg)
    const replaced = await file.load()
    assert.equal(replaced?.type, 'jpeg')
    assert.deepEqual(replaced?.data, jpeg)
    assert.deepEqual(await readdir(directory), ['background.jpg'])
    await file.clear()
    assert.equal(await file.load(), null)
  })
})

test('unsupported and oversized uploads are rejected without touching the stored background', async () => {
  await withDirectory(async (directory) => {
    const file = createBackgroundFile(directory)
    await file.save(png)
    await assert.rejects(
      () => file.save(Buffer.from('hello world, not an image')),
      (error: unknown) => error instanceof ServiceError && error.status === 400,
    )
    await assert.rejects(
      () => file.save(Buffer.concat([png, Buffer.alloc(maxBackgroundBytes)])),
      (error: unknown) => error instanceof ServiceError && error.status === 413,
    )
    assert.equal((await file.load())?.type, 'png')
  })
})
