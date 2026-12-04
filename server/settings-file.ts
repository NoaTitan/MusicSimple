import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { PlayMode } from '../shared/music.ts'

export const settingsDirectory = join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'CloudMusicSimple')
const file = join(settingsDirectory, 'settings.json')

export interface Settings {
  playMode: PlayMode
}

export function parseSettings(text: string): Settings {
  try {
    const value: unknown = JSON.parse(text)
    const stored = value && typeof value === 'object' ? (value as { playMode?: unknown }).playMode : undefined
    return { playMode: stored === 'shuffle' ? 'shuffle' : 'loop' }
  } catch { return { playMode: 'loop' } }
}

export const settingsFile = {
  async load(): Promise<Settings> {
    try { return parseSettings(await readFile(file, 'utf8')) }
    catch { return { playMode: 'loop' } }
  },
  async save(settings: Settings) {
    const temporary = file + '.' + process.pid + '.tmp'
    try {
      await mkdir(dirname(file), { recursive: true })
      await writeFile(temporary, JSON.stringify(settings), { mode: 0o600 })
      await rename(temporary, file)
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined)
    }
  },
}
