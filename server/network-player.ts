import type { Playback, PlayerAction, Song } from '../shared/music.ts'
import { emptyPlayback } from '../shared/music.ts'
import { Mpv } from './mpv.ts'
import { playableTracks } from './player.ts'

export interface SoundSource {
  url: string
  trial?: { start: number; end: number }
}

export class NetworkPlayer {
  private state = emptyPlayback()
  private source?: SoundSource
  private playbackChange = 0
  private tail: Promise<unknown> = Promise.resolve()
  private resolveSource: (id: string) => Promise<SoundSource>
  private mpv = new Mpv(event => {
    if (event.event === 'file-loaded') this.state.buffering = false
    if (event.event !== 'end-file') return
    if (event.reason === 'error') {
      this.state.playing = false
      this.state.buffering = false
      this.state.error = '网易云音源未能播放，请重试或切歌。'
    }
    if (event.reason === 'eof') {
      const change = this.playbackChange
      void this.run(async () => {
        if (change !== this.playbackChange) return
        if (this.state.index + 1 < this.state.queue.length) await this.play(this.state.queue, this.state.index + 1)
        else {
          this.state.playing = false
          this.state.buffering = false
          this.state.position = this.state.duration
        }
      }).catch(() => {
        this.state.playing = false
        this.state.buffering = false
        this.state.error = '下一首没有可用音源。'
      })
    }
  })

  constructor(resolveSource: (id: string) => Promise<SoundSource>) { this.resolveSource = resolveSource }

  reset() {
    ++this.playbackChange
    this.mpv.close()
    this.state = { ...emptyPlayback(), volume: this.state.volume }
    this.source = undefined
  }

  private run<T>(job: () => Promise<T>): Promise<T> {
    const request = this.tail.then(job)
    this.tail = request.catch(() => undefined)
    return request
  }

  private async play(queue: Song[], index: number) {
    const song = queue[index]
    if (!song) return
    const change = ++this.playbackChange
    const source = await this.resolveSource(song.id)
    if (change !== this.playbackChange) return
    const options = source.trial ? `start=${source.trial.start},end=${source.trial.end}` : ''
    await this.mpv.send(['set_property', 'volume', this.state.volume])
    if (change !== this.playbackChange) return
    const duration = source.trial ? source.trial.end - source.trial.start : song.duration
    this.source = source
    this.state = {
      song: source.trial ? { ...song, availability: 'preview' } : song,
      queue, index, position: 0, duration, playing: true, buffering: true,
      volume: this.state.volume, sampledAt: Date.now(),
    }
    try {
      await this.mpv.send(['loadfile', source.url, 'replace', -1, options])
      await this.mpv.send(['set_property', 'pause', false])
    } catch (error) {
      this.state.playing = false
      this.state.buffering = false
      throw error
    }
  }

  async read(): Promise<Playback> {
    const current = this.state
    if (!this.mpv.started || !current.song || current.buffering) return { ...current, sampledAt: Date.now() }
    const inputs = ['time-pos', 'duration', 'pause', 'paused-for-cache']
    const [position, duration, pause, waiting] = await Promise.all(inputs.map(name =>
      this.mpv.send(['get_property', name]).catch(() => undefined),
    ))
    if (current !== this.state) return { ...this.state }
    const offset = this.source?.trial?.start ?? 0
    if (typeof position === 'number') current.position = Math.max(0, Math.min(current.duration || Infinity, position - offset))
    if (typeof duration === 'number' && !this.source?.trial) current.duration = duration
    if (position !== undefined && typeof pause === 'boolean') current.playing = !pause
    return { ...current, buffering: waiting === true, sampledAt: Date.now() }
  }

  act(action: PlayerAction, catalog: Map<string, Song>, snapshot: boolean) {
    return this.run(async () => {
      this.state.error = undefined
      switch (action.type) {
        case 'play':
        case 'play-all':
          await this.play(playableTracks(action.ids, catalog), 0)
          break
        case 'enqueue':
          this.state.queue = [...this.state.queue, ...playableTracks(action.ids, catalog)]
          break
        case 'next':
          await this.play(this.state.queue, this.state.index + 1)
          break
        case 'previous':
          await this.play(this.state.queue, Math.max(0, this.state.index - 1))
          break
        case 'pause':
          if (this.mpv.started && this.state.song) await this.mpv.send(['set_property', 'pause', true])
          this.state.playing = false
          break
        case 'resume':
          if (!this.state.song || this.state.position >= this.state.duration || !this.mpv.started) {
            await this.play(this.state.queue, Math.max(0, this.state.index))
          } else {
            await this.mpv.send(['set_property', 'pause', false])
            this.state.playing = true
          }
          break
        case 'seek':
          if (this.mpv.started && this.state.song) {
            const position = Math.min(action.position, this.state.duration || action.position)
            await this.mpv.send(['seek', position + (this.source?.trial?.start ?? 0), 'absolute+exact'])
            this.state.position = position
          }
          break
        case 'volume':
          if (this.mpv.started) await this.mpv.send(['set_property', 'volume', action.volume])
          this.state.volume = action.volume
          break
      }
      return snapshot ? this.read() : { ok: true }
    })
  }
}
