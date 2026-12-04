export const preferencesKey = 'cloudMusicSimple.preferences.v1'
export const defaultPreferences = { volume: 65, reducedMotion: false, opaque: false }

export function readPreferences(storage: Pick<Storage, 'getItem'>) {
  try {
    const value: unknown = JSON.parse(storage.getItem(preferencesKey) ?? 'null')
    if (!value || typeof value !== 'object') return { ...defaultPreferences }
    const stored = value as Partial<typeof defaultPreferences>
    const volume = stored.volume
    return {
      volume: typeof volume === 'number' && Number.isInteger(volume) && volume >= 0 && volume <= 100
        ? volume : defaultPreferences.volume,
      reducedMotion: stored.reducedMotion === true,
      opaque: stored.opaque === true,
    }
  } catch { return { ...defaultPreferences } }
}
