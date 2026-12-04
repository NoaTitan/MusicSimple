import type { Playback, PlayerAction, PlayMode, Song } from '../shared/music.ts'
import { emptyPlayback } from '../shared/music.ts'

export class ServiceError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function playableTracks(ids: string[], catalog: Map<string, Song>) {
  const songs = ids.map(id => catalog.get(id))
  if (songs.some(song => !song)) {
    throw new ServiceError(400, 'UNKNOWN_TRACK', '曲目信息已过期，请刷新列表')
  }
  const playable = songs.filter((song): song is Song => Boolean(song && song.availability !== 'unavailable'))
  if (!playable.length) throw new ServiceError(422, 'NO_AUDIO', '这首曲目暂时没有可播放的音源')
  return playable
}

export function startIndex(queue: Song[], start?: string) {
  const index = start ? queue.findIndex(song => song.id === start) : 0
  return index < 0 ? 0 : index
}

export class PlayOrder {
  private mode: PlayMode
  private length = 0
  private order: number[] = []
  private cursor = -1

  constructor(mode: PlayMode = 'loop') { this.mode = mode }

  get current() { return this.mode }

  reset(length: number) {
    this.length = Math.max(0, length)
    this.order = []
    this.cursor = -1
  }

  append(count: number) {
    if (count <= 0) return
    const start = this.length
    this.length += count
    if (this.mode === 'shuffle') for (let index = start; index < this.length; index++) this.order.push(index)
  }

  setMode(mode: PlayMode, currentIndex: number) {
    this.mode = mode
    this.order = []
    this.cursor = -1
    if (mode === 'shuffle' && this.length > 0) this.build(this.valid(currentIndex))
  }

  advance(index: number) {
    if (this.length === 0) return -1
    if (this.mode === 'loop') return (this.valid(index) + 1) % this.length
    this.locate(index)
    if (this.cursor + 1 < this.order.length) {
      this.cursor += 1
      return this.order[this.cursor]
    }
    this.build(this.valid(index))
    return this.order[Math.min(1, this.order.length - 1)]
  }

  rewind(index: number) {
    if (this.length === 0) return -1
    if (this.mode === 'loop') return (this.valid(index) - 1 + this.length) % this.length
    this.locate(index)
    this.cursor = this.cursor === 0 ? this.order.length - 1 : this.cursor - 1
    return this.order[this.cursor]
  }

  private valid(index: number) {
    return index >= 0 && index < this.length ? index : 0
  }

  private locate(index: number) {
    if (this.order.length !== this.length || !this.order.includes(index)) this.build(this.valid(index))
    else this.cursor = this.order.indexOf(index)
  }

  private build(first: number) {
    const rest: number[] = []
    for (let index = 0; index < this.length; index++) if (index !== first) rest.push(index)
    for (let index = rest.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1))
      const held = rest[index]
      rest[index] = rest[swap]
      rest[swap] = held
    }
    this.order = [first, ...rest]
    this.cursor = 0
  }
}

export class DemoPlayer {
  private state = emptyPlayback()
  private order: PlayOrder

  constructor(mode: PlayMode = 'loop') {
    this.order = new PlayOrder(mode)
    this.state.mode = mode
  }

  setPlayMode(mode: PlayMode) {
    this.order.setMode(mode, this.state.index)
    this.state.mode = mode
  }

  read(): Playback {
    const now = Date.now()
    let position = this.state.position + (this.state.playing ? (now - this.state.sampledAt) / 1000 : 0)
    while (this.state.playing && position >= this.state.duration) {
      const next = this.order.advance(this.state.index)
      const song = this.state.queue[next]
      if (!song || this.state.duration <= 0) {
        this.state.playing = false
        position = this.state.duration
        break
      }
      position -= this.state.duration
      this.select(next)
    }
    Object.assign(this.state, { position, sampledAt: now })
    return this.state
  }

  private select(index: number) {
    const song = this.state.queue[index]
    if (song) Object.assign(this.state, { song, index, position: 0, duration: song.duration })
  }

  act(action: PlayerAction, catalog: Map<string, Song>) {
    this.read()
    switch (action.type) {
      case 'play':
      case 'play-all':
        this.state.queue = playableTracks(action.ids, catalog)
        this.order.reset(this.state.queue.length)
        this.select(startIndex(this.state.queue, action.start))
        this.state.playing = true
        break
      case 'enqueue': {
        const added = playableTracks(action.ids, catalog)
        this.state.queue.push(...added)
        this.order.append(added.length)
        if (!this.state.song) this.select(0)
        break
      }
      case 'seek':
        this.state.position = Math.min(action.position, this.state.duration)
        break
      case 'mode':
        this.setPlayMode(action.mode)
        break
      case 'pause':
        this.state.playing = false
        break
      case 'resume':
        if (this.state.song) {
          if (this.state.position >= this.state.duration) this.state.position = 0
          this.state.playing = true
        }
        break
      case 'next': {
        const next = this.order.advance(this.state.index)
        if (next >= 0) this.select(next)
        break
      }
      case 'previous': {
        const previous = this.order.rewind(this.state.index)
        if (previous >= 0) this.select(previous)
        break
      }
    }
    return this.read()
  }
}
