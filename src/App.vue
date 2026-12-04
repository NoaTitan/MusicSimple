<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowDownUp, AudioLines, CalendarDays, ChevronDown, CircleUserRound, Headphones, Heart, LibraryBig, LogIn, Menu, RefreshCw, Search, Settings2, X } from 'lucide-vue-next'
import CoverArt from './CoverArt.vue'
import PlayerBar from './PlayerBar.vue'
import { useMusic } from './store'

const store = useMusic()
const route = useRoute()
const router = useRouter()
const search = ref('')
const accountOpen = ref(false)
const navOpen = ref(false)
const accountButton = ref<HTMLButtonElement>()
const accountPanel = ref<HTMLElement>()
const label = computed(() => store.session.profile?.name ?? (store.mode === 'demo' ? '演示模式' : '网易云账号'))
const clock = ref(Date.now())
const qrSeconds = computed(() => Math.max(0, Math.ceil(((store.session.authorization?.expiresAt ?? 0) - clock.value) / 1000)))
const qrImage = computed(() => qrSeconds.value > 0 && !store.accountBusy ? store.session.authorization?.image : undefined)
const qrTime = computed(() => `${Math.floor(qrSeconds.value / 60)}:${String(qrSeconds.value % 60).padStart(2, '0')}`)
let qrTicker: number | undefined
let playbackTicker: number | undefined
let sessionTicker: number | undefined

function submitSearch() {
  const keyword = search.value.trim()
  void router.push({ name: 'search', query: keyword ? { q: keyword } : {} })
}

async function selectMode(mode: 'demo' | 'live') {
  if (mode !== store.mode) {
    await router.push({ name: 'daily' })
    await store.setMode(mode)
  }
}

function outside(event: PointerEvent) {
  const target = event.target
  if (target instanceof Node && !accountPanel.value?.contains(target) && !accountButton.value?.contains(target)) accountOpen.value = false
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (accountOpen.value) accountButton.value?.focus()
    accountOpen.value = false
    navOpen.value = false
  }
}

watch(() => route.fullPath, () => {
  if (route.name === 'search') search.value = typeof route.query.q === 'string' ? route.query.q : ''
  navOpen.value = false
}, { immediate: true })
watch(() => store.session.authorization, () => { clock.value = Date.now() })

onMounted(() => {
  if (store.mode === 'demo') void store.loadPlaylists()
  else void store.refreshSession()
  void store.readPlayback()
  playbackTicker = window.setInterval(() => {
    if (store.mode === 'demo' || store.playback.playing || !document.hidden) void store.readPlayback()
  }, 2200)
  sessionTicker = window.setInterval(() => { void store.refreshSession() }, 5600)
  qrTicker = window.setInterval(() => { if (store.session.authorization) clock.value = Date.now() }, 1000)
  document.addEventListener('pointerdown', outside)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  window.clearInterval(playbackTicker)
  window.clearInterval(sessionTicker)
  window.clearInterval(qrTicker)
  document.removeEventListener('pointerdown', outside)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="app-shell" :class="{ 'opaque-ui': store.preferences.opaque, 'reduced-motion': store.preferences.reducedMotion }">
    <div v-if="navOpen" class="nav-scrim" @click="navOpen = false"></div>
    <aside class="sidebar glass" :class="{ 'nav-open': navOpen }">
      <RouterLink to="/daily" class="brand" aria-label="CloudMusic 首页">
        <span class="brand-mark"><AudioLines :size="22" :stroke-width="2.35" /></span>
        <span>CloudMusic<small>SIMPLE PLAYER</small></span>
      </RouterLink>
      <nav aria-label="音乐导航">
        <span class="nav-label">音乐</span>
        <RouterLink class="nav-link" to="/daily"><CalendarDays :size="19" />每日推荐</RouterLink>
        <RouterLink class="nav-link" to="/favorites"><Heart :size="19" />我喜欢的音乐</RouterLink>

        <span class="nav-label playlist-label"><LibraryBig :size="14" />收藏的歌单</span>
        <div class="sidebar-playlists">
          <RouterLink v-for="item in store.playlists" :key="item.id" :to="{ name: 'playlist', params: { id: item.id } }" class="nav-link playlist-link">
            <CoverArt :artwork="item.artwork" /><span>{{ item.title }}</span>
          </RouterLink>
          <template v-if="store.libraryError">
            <span class="nav-empty" role="status">{{ store.libraryError }}</span>
            <button class="nav-link" @click="store.loadPlaylists">重试加载</button>
          </template>
          <span v-else-if="!store.playlists.length" class="nav-empty">{{ store.needsAuthorization ? '登录后同步' : '暂无收藏' }}</span>
        </div>
      </nav>
      <div class="sidebar-bottom"><span class="mode-indicator"></span>{{ store.mode === 'demo' ? '本地演示' : store.authenticated ? '网易云已连接' : '等待网易云授权' }}</div>
    </aside>

    <div class="main-shell">
      <header class="topbar">
        <button class="icon-button mobile-menu" :aria-expanded="navOpen" aria-label="打开音乐导航" @click="navOpen = !navOpen"><Menu :size="22" /></button>
        <form class="search-form" role="search" @submit.prevent="submitSearch">
          <Search :size="18" />
          <input v-model="search" aria-label="搜索歌曲" placeholder="搜索歌曲、歌手或专辑" maxlength="100" />
          <button v-if="search" class="icon-button search-clear" type="button" aria-label="清空搜索" @click="search = ''; if (route.name === 'search') submitSearch()"><X :size="14" /></button>
          <button v-else class="search-submit" type="submit" aria-label="提交搜索"><span>搜索</span></button>
        </form>
        <button ref="accountButton" class="account-button" :aria-expanded="accountOpen" aria-label="账号与设置" @click="accountOpen = !accountOpen">
          <span class="avatar"><img v-if="store.session.profile?.avatar" :src="store.session.profile.avatar" alt="" /><CircleUserRound v-else :size="18" /></span>
          <span>{{ label }}</span><ChevronDown :size="14" />
        </button>
        <div v-if="accountOpen" ref="accountPanel" class="account-panel glass">
          <div class="account-title"><Settings2 :size="18" /><strong>账号与设置</strong></div>
          <div class="mode-choice" aria-label="音乐来源">
            <button :class="{ active: store.mode === 'demo' }" :aria-pressed="store.mode === 'demo'" @click="selectMode('demo')"><Headphones :size="15" />演示</button>
            <button :class="{ active: store.mode === 'live' }" :aria-pressed="store.mode === 'live'" @click="selectMode('live')"><ArrowDownUp :size="15" />网易云</button>
          </div>
          <template v-if="store.mode === 'live'">
            <p class="account-status" role="status">{{ store.session.status === 'ready' ? '已连接网易云音乐' : store.accountBusy ? '正在生成二维码…' : qrImage ? '请用手机网易云音乐 App 扫描下方二维码。' : store.session.status === 'authorizing' || store.session.status === 'expired' ? '授权已过期，请重新生成二维码。' : '扫码连接你的网易云账号。' }}</p>
            <div v-if="qrImage" class="account-qr">
              <img :src="qrImage" alt="网易云音乐登录二维码" width="184" height="184" />
              <small>请在 {{ qrTime }} 内扫码</small>
            </div>
            <button v-if="store.session.status !== 'ready'" class="secondary-button qr-action" :disabled="store.accountBusy" @click="store.connect">
              <RefreshCw v-if="store.session.authorization || store.session.status === 'expired'" :size="16" /><LogIn v-else :size="16" />
              {{ store.accountBusy ? '正在生成…' : store.session.authorization || store.session.status === 'expired' ? '换一张二维码' : '网易云扫码授权' }}
            </button>
            <button v-else class="secondary-button" :disabled="store.accountBusy" @click="store.disconnect">退出网易云</button>
            <p v-if="store.accountError" class="account-error" role="alert">{{ store.accountError }}</p>
          </template>
          <label class="setting"><span>降低透明度</span><input type="checkbox" :checked="store.preferences.opaque" @change="store.setPreference('opaque', ($event.target as HTMLInputElement).checked)" /></label>
          <label class="setting"><span>减少动效</span><input type="checkbox" :checked="store.preferences.reducedMotion" @change="store.setPreference('reducedMotion', ($event.target as HTMLInputElement).checked)" /></label>
        </div>
      </header>
      <main id="main" tabindex="0"><RouterView /></main>
    </div>
    <PlayerBar />
  </div>
</template>
