import type { Playlist, Song } from './music.ts'

const tracks = [
  ['雾起清晨', '北岸邮差', '海岸来信'],
  ['留在暮色里', '玻璃岛', '日落之前'],
  ['蓝色轨道', '月球气象站', '月相'],
  ['等一盏灯', '小城市合奏团', '街角电影院'],
  ['穿过旷野', '林间漫步', '另一种绿'],
  ['慢慢潜入', '微光电台', '水下十米'],
  ['窗边的光', '灰屿', '房间里的太阳'],
  ['潮水以北', '北岸邮差', '海岸来信'],
  ['峡谷来风', '林间漫步', '另一种绿'],
  ['云端群岛', '玻璃岛', '日落之前'],
  ['打烊之后', '小城市合奏团', '街角电影院'],
  ['第一场雪', '月球气象站', '月相'],
]

export const demoSongs: Song[] = tracks.map(([title, artist, album], index) => ({
  id: `demo-${index + 1}`, title, artist, album, duration: 32,
  artwork: { tile: index }, availability: 'available',
  audio: `/audio/study-${(index % 4) + 1}.wav`,
}))

export const demoPlaylists: Playlist[] = [
  { id: 'low-tide', title: '潮汐留声', description: '适合放慢一点的时刻。', artwork: { tile: 5 }, count: 7 },
  { id: 'late-night', title: '晚安电台', description: '日落之后的轻音乐。', artwork: { tile: 2 }, count: 6 },
  { id: 'empty-road', title: '无人公路', description: '把窗摇下来，听风。', artwork: { tile: 8 }, count: 5 },
]

export const demoPlaylistSongs: Record<string, Song[]> = {
  'low-tide': demoSongs.filter((_, i) => [0, 1, 4, 5, 7, 8, 9].includes(i)),
  'late-night': demoSongs.filter((_, i) => [1, 2, 3, 5, 9, 10].includes(i)),
  'empty-road': demoSongs.filter((_, i) => [0, 4, 7, 8, 11].includes(i)),
}
