export type PlayMode = 'loop' | 'shuffle'
export type Availability = 'available' | 'preview' | 'unavailable' | 'unknown'

export interface Artwork {
  url?: string
}

export interface Song {
  id: string
  title: string
  artist: string
  album: string
  duration: number
  artwork?: Artwork
  availability: Availability
}

export interface Playlist {
  id: string
  title: string
  description?: string
  artwork?: Artwork
  count?: number
}

export interface TrackList {
  songs: Song[]
  total?: number
  incomplete: boolean
}

export interface PlaylistDetail extends TrackList {
  playlist: Playlist
}

export interface Session {
  status: 'signed-out' | 'authorizing' | 'ready' | 'expired'
  profile?: { name: string; avatar?: string }
  authorization?: { image: string; expiresAt: number }
}

export interface Playback {
  song: Song | null
  queue: Song[]
  index: number
  position: number
  duration: number
  mode: PlayMode
  playing: boolean
  buffering?: boolean
  sampledAt: number
  error?: string
}

export type PlayerAction =
  | { type: 'play' | 'play-all'; ids: string[]; start?: string }
  | { type: 'enqueue'; ids: string[] }
  | { type: 'select'; index: number }
  | { type: 'seek'; position: number }
  | { type: 'mode'; mode: PlayMode }
  | { type: 'pause' | 'resume' | 'next' | 'previous' }

export const maxBackgroundBytes = 8 * 1024 * 1024

export function playbackPosition(playback: Playback, now: number, pending = false) {
  if (pending) return 0
  const elapsed = playback.playing && playback.buffering !== true ? Math.max(0, now - playback.sampledAt) / 1000 : 0
  return Math.min(playback.duration, playback.position + elapsed)
}

export const emptyPlayback = (): Playback => ({
  song: null, queue: [], index: -1, position: 0, duration: 0,
  mode: 'loop', playing: false, sampledAt: Date.now(),
})
