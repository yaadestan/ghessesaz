<script setup lang="ts">
import { fa } from '../digits'
import { useProduction } from '../stores/production'
import ProgressLine from './ProgressLine.vue'

const production = useProduction()
</script>

<template>
  <ProgressLine v-if="production.loading" :share="production.loading.share" :label="`آماده‌کردن ${production.loading.what}`" />
  <ProgressLine v-else-if="production.running" :share="production.done / production.total" :label="`${fa(production.done)} از ${fa(production.total)} تکه${production.minutesLeft ? `، حدود ${fa(production.minutesLeft)} دقیقه مانده` : ''}`" />
  <p v-if="production.error" class="warn" role="alert">{{ production.error }}</p>
</template>
