<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { CalendarDays, Disc3, Heart, ListMusic, Play, RotateCcw, Search, Waves } from 'lucide-vue-next'
import CoverArt from './CoverArt.vue'
import TrackList from './TrackList.vue'
import { ApiError, useMusic } from './store'
import type { PlaylistDetail, TrackList as Tracks } from '../shared/music'

const route = useRoute()
const store = useMusic()
const page = computed(() => String(route.name))
const query = computed(() => typeof route.query.q === 'string' ? route.query.q.trim().slice(0, 100) : '')
const target = computed(() => {
  if (page.value === 'search') return query.value ? `search?q=${encodeURIComponent(query.value)}` : ''
  if (page.value === 'playlist') return `playlists/${encodeURIComponent(String(route.params.id))}`
  return page.value === 'daily' || page.value === 'favorites' ? page.value : ''
})
const empty: Tracks = { songs: [], incomplete: false }
const data = shallowRef<Tracks | PlaylistDetail>()
const result = computed(() => data.value ?? empty)
const playlist = computed(() => data.value && 'playlist' in data.value ? data.value.playlist : undefined)
const loading = ref(false)
const failure = ref('')
const heading = computed(() => ({ daily: '今日推荐', favorites: '我喜欢的音乐', playlist: playlist.value?.title ?? '收藏歌单', search: '歌曲搜索' })[page.value] ?? '')
const displayedDate = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Shanghai' }).format(new Date())
const canPlay = computed(() => result.value.songs.some(song => song.availability !== 'unavailable'))
const count = computed(() => result.value.total ?? result.value.songs.length)
let request = 0

async function load(force = false) {
  const id = ++request
  const endpoint = target.value
  failure.value = ''
  loading.value = false
  if (!store.authenticated || !endpoint) {
    data.value = undefined
    return
  }
  const cached = store.readPage(endpoint)
  data.value = cached?.data
  if (cached?.fresh && !force) return
  loading.value = true
  try {
    const loaded = await store.loadPage(endpoint, force)
    if (id !== request) return
    data.value = loaded
  } catch (error) {
    if (id !== request) return
    if (error instanceof ApiError && error.code === 'AUTH' && store.mode === 'live') store.expire()
    else failure.value = error instanceof Error ? error.message : '曲目加载失败'
  } finally {
    if (id === request) loading.value = false
  }
}

watch(() => route.fullPath, () => { document.getElementById('main')?.scrollTo(0, 0) })
watch([target, () => store.mode, () => store.authenticated, () => store.likesRevision], () => void load(), { immediate: true })
onBeforeUnmount(() => { request++ })

function playAll() {
  const songs = result.value.songs.filter(song => song.availability !== 'unavailable')
  if (songs.length) void store.act({ type: 'play-all', ids: songs.map(song => song.id) }, songs[0])
}
</script>

<template>
  <section class="music-page">
    <template v-if="page === 'daily'">
      <div class="page-intro">
        <div class="date"><CalendarDays :size="15" />{{ displayedDate }}</div>
        <h1>{{ heading }}</h1>
        <p>今天，从喜欢的声音开始</p>
      </div>
      <div class="hero">
        <div class="hero-art"></div>
        <div class="hero-content">
          <span class="hero-label"><Waves :size="16" /> 每日歌单</span>
          <h2>{{ store.mode === 'demo' ? '沿着海岸线' : '每日推荐歌曲' }}</h2>
          <p>{{ store.mode === 'demo' ? '让温柔的旋律，陪你慢慢进入今天' : '来自网易云音乐的当日个性化推荐' }}</p>
          <button class="primary-button" :disabled="!canPlay || store.playerBusy" @click="playAll"><Play :size="16" fill="currentColor" />播放全部</button>
        </div>
      </div>
    </template>
    <div v-else class="page-intro subpage-intro">
      <div v-if="page === 'favorites'" class="page-symbol"><Heart :size="25" /></div>
      <CoverArt v-if="page === 'playlist'" :artwork="playlist?.artwork" priority />
      <div v-if="page === 'search'" class="page-symbol"><Search :size="25" /></div>
      <div>
        <h1>{{ heading }}</h1>
        <p v-if="page === 'search' && query">“{{ query }}” 的搜索结果</p>
        <p v-else-if="page === 'playlist' && playlist?.description">{{ playlist.description }}</p>
        <p v-else-if="page === 'favorites'">你的红心收藏</p>
      </div>
    </div>

    <section class="song-section" aria-label="曲目列表">
      <div class="section-header">
        <div>{{ page === 'daily' ? '今日曲目' : page === 'search' ? '搜索结果' : '歌曲' }} <small v-if="data && store.authenticated">{{ count }} 首</small></div>
        <div class="section-actions">
          <small v-if="loading && data" role="status">正在刷新…</small>
          <button v-if="page !== 'daily' && canPlay" class="secondary-button" :disabled="store.playerBusy" @click="playAll"><Play :size="15" />播放全部</button>
          <button v-if="target && store.authenticated" class="icon-button refresh-button" :aria-label="page === 'daily' ? '刷新今日曲目' : '刷新曲目'" :disabled="loading" @click="load(true)"><RotateCcw :size="17" /></button>
        </div>
      </div>
      <div v-if="store.needsAuthorization" class="empty-state"><Disc3 :size="25" /><strong>等待网易云授权</strong><span>在右上角打开账号面板，扫码后读取音乐</span></div>
      <div v-else-if="loading && !data" class="empty-state" role="status"><span class="spinner"></span><span>正在加载曲目…</span></div>
      <div v-else-if="failure && !data" class="empty-state" role="alert"><strong>{{ failure }}</strong><button class="secondary-button" @click="load(true)">重试</button></div>
      <template v-else>
        <div v-if="failure" class="notice" role="status">刷新失败，正在显示上次加载的内容{{ failure }}</div>
        <div v-if="result.incomplete" class="notice" role="status">当前已加载 {{ result.songs.length }} 首{{ result.total !== undefined ? '，共 ' + result.total + ' 首' : '' }}，网易云返回的列表可能不完整</div>
        <TrackList v-if="result.songs.length" :songs="result.songs" />
        <div v-else class="empty-state">
          <Search v-if="page === 'search'" :size="24" /><ListMusic v-else :size="24" />
          <strong>{{ page === 'search' ? (query ? '没有找到匹配的歌曲' : '搜索你想听的歌') : '列表暂时没有曲目' }}</strong>
          <span v-if="page === 'search'">{{ query ? '试试其他歌名或歌手' : '在顶部输入歌名或歌手' }}</span>
        </div>
      </template>
    </section>
  </section>
</template>
