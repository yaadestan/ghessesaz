<script setup lang="ts">
import type { Piece } from './markdown'

defineProps<{ pieces: readonly Piece[] }>()
</script>

<template>
  <template v-for="(piece, i) in pieces" :key="i"><strong v-if="piece.kind === 'strong'">{{ piece.text }}</strong><bdi v-else-if="piece.kind === 'code'"><code>{{ piece.text }}</code></bdi><a v-else-if="piece.kind === 'link'" :href="piece.href" target="_blank" rel="noopener">{{ piece.text }}</a><template v-else>{{ piece.text }}</template></template>
</template>
