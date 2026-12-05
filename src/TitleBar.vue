<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Copy, Minus, Square, X } from 'lucide-vue-next'

const maximized = ref(false)
let unsubscribe: (() => void) | undefined

function minimize() {
  window.desktopWindow?.minimize()
}

function toggleMaximize() {
  window.desktopWindow?.toggleMaximize()
}

function close() {
  window.desktopWindow?.close()
}

onMounted(async () => {
  const desktop = window.desktopWindow
  if (!desktop) return
  unsubscribe = desktop.onStateChanged(state => { maximized.value = state.maximized })
  try { maximized.value = (await desktop.getState()).maximized }
  catch { maximized.value = false }
})

onBeforeUnmount(() => unsubscribe?.())
</script>

<template>
  <header class="titlebar">
    <div class="titlebar-brand" @dblclick.prevent="toggleMaximize">
      <span>CloudMusic Simple</span>
    </div>
    <div class="window-controls">
      <button type="button" aria-label="最小化" title="最小化" @click="minimize"><Minus :size="16" /></button>
      <button type="button" :aria-label="maximized ? '还原' : '最大化'" :title="maximized ? '还原' : '最大化'" @click="toggleMaximize">
        <Copy v-if="maximized" :size="14" />
        <Square v-else :size="14" />
      </button>
      <button type="button" class="window-close" aria-label="收起至托盘" title="收起至托盘" @click="close"><X :size="17" /></button>
    </div>
  </header>
</template>
