<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ListMusic, LoaderCircle, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-vue-next'
import CoverArt from './CoverArt.vue'
import { useMusic } from './store'

const store = useMusic()
const audio = ref<HTMLAudioElement>()
const queueOpen = ref(false)
const autoplayBlocked = ref(false)
const buffering = ref(false)
const seek = ref<number>()
const volumeDraft = ref<number>()
const clock = ref(Date.now())
const song = computed(() => store.playback.song)
const displayedSong = computed(() => store.pendingSong ?? song.value)
const loadingSound = computed(() => Boolean(store.pendingSong) || store.playback.buffering === true || buffering.value)
const volume = computed(() => volumeDraft.value ?? store.preferences.volume)
const active = computed(() => store.playback.playing && !autoplayBlocked.value)
const position = computed(() => {
  if (store.pendingSong) return 0
  const p = store.playback
  const elapsed = active.value && !loadingSound.value ? Math.max(0, clock.value - p.sampledAt) / 1000 : 0
  return Math.min(p.duration, seek.value ?? (p.position + elapsed))
})
const colors = ['#87b0bc', '#bbaac7', '#839cc7', '#c9a66c', '#99bca5', '#80bbd1', '#c7a282', '#93bdae', '#cf9e84']
const playerTint = computed(() => {
  const image = displayedSong.value?.artwork?.url
  return image ? { '--player-image': `url("${image}")` } : { '--player-tint': colors[(displayedSong.value?.artwork?.tile ?? 0) % colors.length] }
})
const time = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`
let timer: number | undefined

async function syncAudio(force = false) {
  const el = audio.value
  const p = store.playback
  if (!el || store.mode !== 'demo' || !p.song?.audio) {
    el?.pause()
    buffering.value = false
    return
  }
  el.volume = volume.value / 100
  if (el.getAttribute('src') !== p.song.audio) {
    el.src = p.song.audio
    autoplayBlocked.value = false
  }
  const target = Math.min(p.duration, p.position + (p.playing ? Math.max(0, Date.now() - p.sampledAt) / 1000 : 0))
  if (force || Math.abs(el.currentTime - target) > 0.65) el.currentTime = target
  if (p.playing && el.paused && !autoplayBlocked.value && target < p.duration) {
    try { await el.play() }
    catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') autoplayBlocked.value = true
    }
  } else if (!p.playing) {
    el.pause()
    buffering.value = false
  }
}

async function togglePlayback() {
  if (autoplayBlocked.value) {
    autoplayBlocked.value = false
    await syncAudio(true)
  } else if (song.value) {
    await store.act({ type: active.value ? 'pause' : 'resume' })
    await syncAudio(true)
  }
}

function changePosition() {
  const value = seek.value
  if (value !== undefined) store.seekTo(value)
  seek.value = undefined
  if (store.mode === 'demo') void syncAudio(true)
}

function previewVolume(value: number) {
  volumeDraft.value = value
  if (store.mode === 'demo' && audio.value) audio.value.volume = value / 100
}

function changeVolume(value: number) {
  store.setVolume(value)
  volumeDraft.value = undefined
}

watch(() => [store.playback, store.preferences.volume, store.mode], async () => {
  await nextTick()
  await syncAudio()
})
onMounted(() => { timer = window.setInterval(() => { clock.value = Date.now() }, 250) })
onBeforeUnmount(() => window.clearInterval(timer))
</script>

<template>
  <audio ref="audio" preload="auto" @loadedmetadata="syncAudio()" @ended="store.readPlayback()"
    @waiting="buffering = active" @playing="buffering = false" @pause="buffering = false"
    @error="buffering = false; store.playerError = '本地音频加载失败，请重试。'"></audio>
  <div v-if="queueOpen" class="queue-panel glass" role="region" aria-label="播放队列">
    <div class="queue-title"><strong>播放队列 <small>{{ store.playback.queue.length }} 首</small></strong><button class="icon-button" aria-label="关闭队列" @click="queueOpen = false"><X :size="18" /></button></div>
    <p v-if="!store.playback.queue.length" class="queue-empty">播放歌曲或把它加入队列。</p>
    <ol v-else><li v-for="(track, index) in store.playback.queue" :key="track.id + '-' + index" :class="{ current: index === store.playback.index }"><CoverArt :artwork="track.artwork" /><span><strong>{{ track.title }}</strong><small>{{ track.artist }}</small></span><span v-if="index === store.playback.index" class="queue-status">当前</span></li></ol>
  </div>
  <div class="player-wrapper">
    <div v-if="store.playerError || autoplayBlocked" class="player-notice" role="status">
      {{ store.playerError || '浏览器需要一次点击才能恢复音频。' }}
      <button v-if="autoplayBlocked" class="text-button" @click="togglePlayback">继续播放</button>
      <button v-else class="icon-button" aria-label="关闭播放提示" @click="store.playerError = ''"><X :size="16" /></button>
    </div>
    <footer class="player glass" :style="playerTint" aria-label="音乐播放器">
      <div class="now-playing">
        <CoverArt :artwork="displayedSong?.artwork" />
        <div><strong>{{ displayedSong?.title ?? '暂无播放' }}</strong>
          <small v-if="loadingSound" class="loading-sound" role="status">正在加载音源…</small>
          <small v-else>{{ displayedSong?.artist ?? '选择一首歌开始' }}</small>
        </div>
      </div>
      <div class="transport">
        <div class="transport-buttons">
          <button class="icon-button" aria-label="上一首" :disabled="!song || store.playerBusy" @click="store.act({ type: 'previous' })"><SkipBack :size="19" fill="currentColor" /></button>
          <button class="round-play" :aria-label="loadingSound ? '正在加载音源' : active ? '暂停' : '播放'" :disabled="(!song && !loadingSound) || store.playerBusy" @click="togglePlayback">
            <LoaderCircle v-if="loadingSound" :size="20" class="player-spinner" /><Pause v-else-if="active" :size="20" fill="currentColor" /><Play v-else :size="19" fill="currentColor" />
          </button>
          <button class="icon-button" aria-label="下一首" :disabled="store.playback.index + 1 >= store.playback.queue.length || store.playerBusy" @click="store.act({ type: 'next' })"><SkipForward :size="19" fill="currentColor" /></button>
        </div>
        <div class="timeline">
          <span>{{ time(position) }}</span>
          <input aria-label="播放进度" type="range" min="0" :max="store.playback.duration || 1" step="0.1" :value="position" :disabled="!song || !store.playback.duration || store.playerBusy"
            :style="{ '--range': (store.playback.duration ? position / store.playback.duration * 100 : 0) + '%' }"
            @input="seek = Number(($event.target as HTMLInputElement).value)" @change="changePosition" />
          <span>{{ time(store.playback.duration) }}</span>
        </div>
      </div>
      <div class="player-actions">
        <button class="icon-button" :aria-label="volume ? '静音' : '取消静音'" @click="changeVolume(volume ? 0 : 65)"><Volume2 v-if="volume" :size="18" /><VolumeX v-else :size="18" /></button>
        <input aria-label="音量" class="volume-range" type="range" min="0" max="100" :value="volume" :style="{ '--range': volume + '%' }"
          @input="previewVolume(Number(($event.target as HTMLInputElement).value))" @change="changeVolume(Number(($event.target as HTMLInputElement).value))" />
        <button class="icon-button queue-button" :aria-pressed="queueOpen" aria-label="播放队列" @click="queueOpen = !queueOpen"><ListMusic :size="22" /></button>
      </div>
    </footer>
  </div>
</template>
