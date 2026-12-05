<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Heart, ListMusic, LoaderCircle, Pause, Play, Repeat, Shuffle, SkipBack, SkipForward, X } from 'lucide-vue-next'
import CoverArt from './CoverArt.vue'
import { playbackPosition } from '../shared/music'
import { useMusic } from './store'

const store = useMusic()
const queueOpen = ref(false)
const queuePanel = ref<HTMLElement>()
const queueList = ref<HTMLOListElement>()
const queueButton = ref<HTMLButtonElement>()
const seek = ref<number>()
const clock = ref(Date.now())
const song = computed(() => store.playback.song)
const displayedSong = computed(() => store.pendingSong ?? song.value)
const loadingSound = computed(() => Boolean(store.pendingSong) || store.playback.buffering === true)
const active = computed(() => store.playback.playing)
const position = computed(() => {
  if (store.pendingSong) return 0
  return Math.min(store.playback.duration, seek.value ?? playbackPosition(store.playback, clock.value))
})
const time = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`
const liked = computed(() => Boolean(displayedSong.value && store.liked.has(displayedSong.value.id)))
const shuffled = computed(() => store.playback.mode === 'shuffle')
let timer: number | undefined

async function togglePlayback() {
  if (song.value) await store.act({ type: active.value ? 'pause' : 'resume' })
}

function changePosition() {
  const value = seek.value
  if (value !== undefined) store.seekTo(value)
  seek.value = undefined
}

function outside(event: PointerEvent) {
  const target = event.target
  if (!queueOpen.value || !(target instanceof Node) || queuePanel.value?.contains(target) || queueButton.value?.contains(target)) return
  queueOpen.value = false
}

function scrollToCurrent(behavior: ScrollBehavior = 'auto') {
  const list = queueList.value
  const current = list?.querySelector<HTMLElement>('[aria-current="true"]')
  if (!list || !current) return
  const listBounds = list.getBoundingClientRect()
  const currentBounds = current.getBoundingClientRect()
  const top = list.scrollTop + currentBounds.top - listBounds.top - (list.clientHeight - currentBounds.height) / 2
  list.scrollTo({ top: Math.max(0, top), behavior })
}

watch(queueOpen, async open => {
  if (!open) return
  await nextTick()
  scrollToCurrent()
})
watch([() => store.playback.index, () => store.playback.song?.id], async () => {
  if (!queueOpen.value) return
  await nextTick()
  scrollToCurrent(store.preferences.reducedMotion ? 'auto' : 'smooth')
})

onMounted(() => {
  timer = window.setInterval(() => { clock.value = Date.now() }, 250)
  document.addEventListener('pointerdown', outside)
})
onBeforeUnmount(() => {
  window.clearInterval(timer)
  document.removeEventListener('pointerdown', outside)
})
</script>

<template>
  <div v-if="queueOpen" ref="queuePanel" class="queue-panel glass" role="region" aria-label="播放队列">
    <div class="queue-title"><strong>播放队列 <small>{{ store.playback.queue.length }} 首</small></strong></div>
    <p v-if="!store.playback.queue.length" class="queue-empty">播放歌曲或把它加入队列</p>
    <ol v-else ref="queueList">
      <li v-for="(track, index) in store.playback.queue" :key="track.id + '-' + index" :class="{ current: index === store.playback.index }">
        <button class="queue-item" :aria-label="'播放 ' + track.title" :aria-current="index === store.playback.index ? 'true' : undefined" @click="store.act({ type: 'select', index }, track)">
          <CoverArt :artwork="track.artwork" />
          <span><strong>{{ track.title }}</strong><small>{{ track.artist }}</small></span>
          <span v-if="index === store.playback.index" class="queue-status">当前</span>
        </button>
      </li>
    </ol>
  </div>
  <div class="player-wrapper">
    <div v-if="store.playerError || store.likeError" class="player-notice glass" role="status">
      {{ store.playerError || store.likeError }}
      <button class="icon-button" aria-label="关闭提示" @click="store.playerError = ''; store.likeError = ''"><X :size="16" /></button>
    </div>
    <footer class="player glass" aria-label="音乐播放器">
      <div class="now-playing">
        <RouterLink class="now-playing-link" :to="{ name: 'now-playing' }" aria-label="打开播放页" title="打开播放页">
          <CoverArt :artwork="displayedSong?.artwork" />
          <div><strong>{{ displayedSong?.title ?? '暂无播放' }}</strong>
            <small v-if="loadingSound" class="loading-sound" role="status">正在加载音源…</small>
            <small v-else>{{ displayedSong?.artist ?? '选择一首歌开始' }}</small>
          </div>
        </RouterLink>
      </div>
      <div class="transport">
        <div class="transport-buttons">
          <button class="icon-button" aria-label="上一首" :disabled="!song || store.playerBusy" @click="store.act({ type: 'previous' })"><SkipBack :size="19" fill="currentColor" /></button>
          <button class="round-play" :aria-label="loadingSound ? '正在加载音源' : active ? '暂停' : '播放'" :disabled="(!song && !loadingSound) || store.playerBusy" @click="togglePlayback">
            <LoaderCircle v-if="loadingSound" :size="20" class="player-spinner" /><Pause v-else-if="active" :size="20" fill="currentColor" /><Play v-else :size="19" fill="currentColor" />
          </button>
          <button class="icon-button" aria-label="下一首" :disabled="!store.playback.queue.length || store.playerBusy" @click="store.act({ type: 'next' })"><SkipForward :size="19" fill="currentColor" /></button>
        </div>
        <div class="timeline">
          <span>{{ time(position) }}</span>
          <input aria-label="播放进度" type="range" min="0" :max="store.playback.duration || 1" step="0.1" :value="position" :disabled="!song || !store.playback.duration || store.playerBusy"
            :style="{ '--range-ratio': String(store.playback.duration ? position / store.playback.duration : 0) }"
            @input="seek = Number(($event.target as HTMLInputElement).value)" @change="changePosition" />
          <span>{{ time(store.playback.duration) }}</span>
        </div>
      </div>
      <div class="player-actions">
        <button v-if="displayedSong && store.authenticated" class="icon-button like-button" :aria-pressed="liked" :aria-label="(liked ? '取消喜欢 ' : '喜欢 ') + displayedSong.title" @click="store.setLiked(displayedSong.id, !liked)"><Heart :size="18" :fill="liked ? 'currentColor' : 'none'" /></button>
        <button class="icon-button mode-button" :aria-label="shuffled ? '播放模式：随机播放' : '播放模式：列表循环'" @click="store.act({ type: 'mode', mode: shuffled ? 'loop' : 'shuffle' })"><Shuffle v-if="shuffled" :size="18" /><Repeat v-else :size="18" /></button>
        <button ref="queueButton" class="icon-button queue-button" :aria-pressed="queueOpen" aria-label="播放队列" @click="queueOpen = !queueOpen"><ListMusic :size="18" /></button>
      </div>
    </footer>
  </div>
</template>
