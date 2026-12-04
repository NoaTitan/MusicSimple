<script setup lang="ts">
import { computed } from 'vue'
import { Music2 } from 'lucide-vue-next'
import type { Artwork } from '../shared/music'

const props = defineProps<{ artwork?: Artwork; priority?: boolean }>()
const tile = computed(() => {
  const index = props.artwork?.tile
  return index === undefined ? undefined : {
    backgroundPosition: `${(index % 4) * 100 / 3}% ${Math.floor(index / 4) * 100 / 3}%`,
  }
})
</script>

<template>
  <span class="cover-art" aria-hidden="true">
    <img v-if="artwork?.url" :src="artwork.url" alt="" :loading="priority ? 'eager' : 'lazy'" @error="($event.target as HTMLImageElement).hidden = true" />
    <span v-else-if="tile" class="cover-atlas" :style="tile"></span>
    <Music2 v-else :size="19" :stroke-width="1.6" />
  </span>
</template>
