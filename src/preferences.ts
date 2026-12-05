import { defaultPreferences, parsePreferences } from '../shared/music.ts'

export { defaultPreferences } from '../shared/music.ts'
export const preferencesKey = 'cloudMusicSimple.preferences.v1'

export function readPreferences(storage: Pick<Storage, 'getItem'>) {
  try {
    return parsePreferences(JSON.parse(storage.getItem(preferencesKey) ?? 'null')) ?? { ...defaultPreferences }
  } catch { return { ...defaultPreferences } }
}
