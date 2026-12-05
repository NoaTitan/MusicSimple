import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parsePreferences, type PlayMode, type Preferences } from '../shared/music.ts'
import { dataDirectory } from './data-directory.ts'

export const settingsDirectory = dataDirectory
const file = join(settingsDirectory, 'settings.json')

export interface Settings {
  playMode: PlayMode
  preferences?: Preferences
}

export function parseSettings(text: string): Settings {
  try {
    const value: unknown = JSON.parse(text)
    const stored = value && typeof value === 'object' ? value as { playMode?: unknown; preferences?: unknown } : {}
    const playMode = stored.playMode === 'shuffle' ? 'shuffle' : 'loop'
    const preferences = parsePreferences(stored.preferences)
    return preferences ? { playMode, preferences } : { playMode }
  } catch { return { playMode: 'loop' } }
}

export function mergeSettings(current: Settings, patch: Partial<Settings>): Settings {
  return { ...current, ...patch }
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
