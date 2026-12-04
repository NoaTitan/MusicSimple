export const pageCacheTtlMs = 10 * 60 * 1000

export class PageCache<T> {
  private entries = new Map<string, { data: T; expiresAt: number }>()
  private pending = new Map<string, Promise<T>>()

  read(key: string) {
    const entry = this.entries.get(key)
    if (!entry) return undefined
    this.entries.delete(key)
    this.entries.set(key, entry)
    return { data: entry.data, fresh: Date.now() < entry.expiresAt }
  }

  load(key: string, fetchPage: () => Promise<T>, force = false): Promise<T> {
    const active = this.pending.get(key)
    if (active) return active
    const cached = this.read(key)
    if (cached?.fresh && !force) return Promise.resolve(cached.data)

    const request = Promise.resolve().then(fetchPage).then(data => {
      if (this.pending.get(key) === request) {
        this.entries.delete(key)
        this.entries.set(key, { data, expiresAt: Date.now() + pageCacheTtlMs })
        if (this.entries.size > 48) {
          const oldest = this.entries.keys().next().value
          if (oldest !== undefined) this.entries.delete(oldest)
        }
      }
      return data
    }).finally(() => {
      if (this.pending.get(key) === request) this.pending.delete(key)
    })
    this.pending.set(key, request)
    return request
  }

  delete(key: string) {
    this.entries.delete(key)
    this.pending.delete(key)
  }

  clear() {
    this.entries.clear()
    this.pending.clear()
  }
}
