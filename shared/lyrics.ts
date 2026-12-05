export interface LyricLine {
  timeMs?: number
  text: string
}

export interface Lyrics {
  lines: LyricLine[]
  timed: boolean
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const string = (value: unknown) => typeof value === 'string' ? value : ''

function timestamp(value: string) {
  const match = /^(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?$/.exec(value)
  if (!match) return
  const fraction = match[3]?.padEnd(3, '0') ?? '000'
  return Number(match[1]) * 60_000 + Number(match[2]) * 1000 + Number(fraction)
}

function timedLines(lines: LyricLine[]): LyricLine[] {
  const seen = new Set<string>()
  return lines.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0)).filter(line => {
    const key = `${line.timeMs}\0${line.text}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function parseLrc(source: string): Lyrics {
  const rows = source.replace(/^\uFEFF/, '').split(/\r?\n/)
  let offset = 0
  for (const row of rows) {
    const match = /^\s*\[offset:([+-]?\d+)\]\s*$/i.exec(row)
    if (match) offset = Number(match[1])
  }

  const timed: LyricLine[] = []
  const plain: string[] = []
  for (const row of rows) {
    const line = row.trim()
    if (!line || /^\[[a-z]+:/i.test(line)) continue
    const prefix = /^(?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\])+/.exec(line)?.[0]
    if (!prefix) {
      plain.push(line)
      continue
    }
    const text = line.slice(prefix.length).trim()
    if (!text) continue
    for (const match of prefix.matchAll(/\[(\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?)\]/g)) {
      const timeMs = timestamp(match[1])
      if (timeMs !== undefined) timed.push({ timeMs: Math.max(0, timeMs + offset), text })
    }
  }

  return timed.length
    ? { lines: timedLines(timed), timed: true }
    : { lines: plain.map(text => ({ text })), timed: false }
}

export function parseYrcLines(source: string): Lyrics {
  const timed: LyricLine[] = []
  const plain: string[] = []
  for (const row of source.split(/\r?\n/)) {
    const line = row.trim()
    if (!line || line.startsWith('{')) continue
    const header = /^\[(\d+),(\d+)\]/.exec(line)
    if (!header) {
      plain.push(line)
      continue
    }
    const body = line.slice(header[0].length)
    const segments = [...body.matchAll(/\(\d+,\d+,\d+\)([^()]*)/g)]
    const text = (segments.length ? segments.map(match => match[1]).join('') : body.replace(/\([^)]*\)/g, '')).trim()
    if (text) timed.push({ timeMs: Number(header[1]), text })
  }
  return timed.length
    ? { lines: timedLines(timed), timed: true }
    : { lines: plain.map(text => ({ text })), timed: false }
}

export function normalizeLyrics(value: unknown): Lyrics {
  const body = record(value)
  const lrc = parseLrc(string(record(body.lrc).lyric))
  if (lrc.timed) return lrc
  const yrc = parseYrcLines(string(record(body.yrc).lyric))
  if (yrc.timed) return yrc
  if (lrc.lines.length) return lrc
  if (yrc.lines.length) return yrc
  return { lines: [], timed: false }
}

export function activeLineIndex(lines: LyricLine[], positionMs: number): number {
  if (!lines.length || !Number.isFinite(positionMs) || lines[0].timeMs === undefined) return -1
  let low = 0
  let high = lines.length - 1
  let active = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    const timeMs = lines[middle].timeMs
    if (timeMs === undefined) return -1
    if (timeMs <= positionMs) {
      active = middle
      low = middle + 1
    } else high = middle - 1
  }
  return active
}
