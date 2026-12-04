import type { Playback, PlayerAction, Song } from '../shared/music.ts'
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
    throw new ServiceError(400, 'UNKNOWN_TRACK', '曲目信息已过期，请刷新列表。')
  }
  const playable = songs.filter((song): song is Song => Boolean(song && song.availability !== 'unavailable'))
  if (!playable.length) throw new ServiceError(422, 'NO_AUDIO', '这首曲目暂时没有可播放的音源。')
  return playable
}

export class DemoPlayer {
  private state = emptyPlayback()

  read(): Playback {
    const now = Date.now()
    let position = this.state.position + (this.state.playing ? (now - this.state.sampledAt) / 1000 : 0)
    while (this.state.playing && position >= this.state.duration) {
      const next = this.state.queue[this.state.index + 1]
      if (!next) {
        this.state.playing = false
        position = this.state.duration
        break
      }
      position -= this.state.duration
      this.select(this.state.index + 1)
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
        this.select(0)
        this.state.playing = true
        break
      case 'enqueue':
        this.state.queue.push(...playableTracks(action.ids, catalog))
        if (!this.state.song) this.select(0)
        break
      case 'seek':
        this.state.position = Math.min(action.position, this.state.duration)
        break
      case 'volume':
        this.state.volume = action.volume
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
      case 'next':
        this.select(this.state.index + 1)
        break
      case 'previous':
        this.select(Math.max(0, this.state.index - 1))
        break
    }
    return this.read()
  }
}
