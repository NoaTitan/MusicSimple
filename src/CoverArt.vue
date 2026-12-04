<script setup lang="ts">
import { Music2 } from 'lucide-vue-next'
import type { Artwork } from '../shared/music'

defineProps<{ artwork?: Artwork; priority?: boolean }>()
</script>

<template>
  <span class="cover-art" aria-hidden="true">
    <img v-if="artwork?.url" :src="artwork.url" alt="" :loading="priority ? 'eager' : 'lazy'" @error="($event.target as HTMLImageElement).hidden = true" />
    <Music2 v-else :size="19" :stroke-width="1.6" />
  </span>
</template>
