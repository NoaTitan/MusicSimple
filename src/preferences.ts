export const preferencesKey = 'cloudMusicSimple.preferences.v1'
export const defaultPreferences = { reducedMotion: false, opaque: false, backgroundVeil: 35, sidebarCollapsed: false }

function readVeil(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(80, Math.max(0, Math.round(value)))
    : defaultPreferences.backgroundVeil
}

export function readPreferences(storage: Pick<Storage, 'getItem'>) {
  try {
    const value: unknown = JSON.parse(storage.getItem(preferencesKey) ?? 'null')
    if (!value || typeof value !== 'object') return { ...defaultPreferences }
    const stored = value as Partial<typeof defaultPreferences>
    return {
      reducedMotion: stored.reducedMotion === true,
      opaque: stored.opaque === true,
      backgroundVeil: readVeil(stored.backgroundVeil),
      sidebarCollapsed: stored.sidebarCollapsed === true,
    }
  } catch { return { ...defaultPreferences } }
}
